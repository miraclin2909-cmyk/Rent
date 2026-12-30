import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  ADMIN_SESSION_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
  isAdminRole,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { loginSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp, resetRateLimit } from "@/lib/rate-limit";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError, QUOTA_EXHAUSTED_MESSAGE } from "@/lib/api-utils";
import { isCollectionUsingFallback, isQuotaExceededError } from "@/lib/firestore-prisma";
import {
  OTP_TTL_MS,
  generateChallengeId,
  generateOtpCode,
  getMissingProviderMessage,
  hashOtp,
  normalizePhoneE164,
  saveOtpChallenge,
  sendEmailOtp,
  sendSmsOtp,
  serializeOtpChallengeForClient,
} from "@/lib/otp";

function relativeRedirect(path: string, status: 302 | 303 | 307 = 303): NextResponse {
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "/";
  return new NextResponse(null, {
    status,
    headers: { Location: safePath },
  });
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  const isFormSubmit =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");

  let portal: "admin" | "customer" = "customer";

  try {
    const ip = getClientIp(request);

    let rawEmail = "";
    let rawPassword = "";
    let nextPath = "";

    if (isFormSubmit) {
      const fd = await request.formData();
      rawEmail = String(fd.get("email") || "");
      rawPassword = String(fd.get("password") || "");
      portal = fd.get("portal") === "admin" ? "admin" : "customer";
      nextPath = String(fd.get("next") || "");
    } else {
      const body = await request.json();
      rawEmail = String(body?.email || "");
      rawPassword = String(body?.password || "");
      portal = body?.portal === "admin" ? "admin" : "customer";
      nextPath = String(body?.next || "");
    }

    const safeNext =
      nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
        ? nextPath
        : portal === "admin"
        ? "/admin/dashboard"
        : "/";

    const redirectOnError = (message: string) => {
      const base = portal === "admin" ? "/admin/login" : "/login";
      const sp = new URLSearchParams({ error: message });
      if (safeNext && safeNext !== "/" && safeNext !== "/admin/dashboard") {
        sp.set("next", safeNext);
      }
      return relativeRedirect(`${base}?${sp.toString()}`, 303);
    };

    const parsed = loginSchema.safeParse({ email: rawEmail, password: rawPassword });
    if (!parsed.success) {
      const msg = "Please enter a valid email address and password.";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    const data = parsed.data;

    const rlKey = `login:${portal}:${ip}:${data.email}`;
    const rl = checkRateLimit(rlKey, 30, 15 * 60 * 1000);
    if (!rl.allowed) {
      const msg = `Too many login attempts. Retry in ${rl.retryAfterSeconds}s.`;
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 429 });
    }

    let user = await prisma.user.findUnique({
      where: { email: data.email },
      include: { role: true },
    });

    if (!user) {
      user = await prisma.user.findFirst({
        where: { email: { equals: data.email, mode: "insensitive" } },
        include: { role: true },
      });
    }

    if (!user && isCollectionUsingFallback("user")) {
      const msg =
        "Customer account verification is temporarily unavailable because the free-tier database read quota was reached. If you already registered, your account is safely saved—please try signing in again after the daily reset (08:00 UTC / 01:30 PM IST).";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 503 });
    }

    if (!user || !user.isActive) {
      const msg = "Invalid email or password.";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 401 });
    }

    const valid = await verifyPassword(data.password, user.passwordHash);
    if (!valid) {
      const msg = "Invalid email or password.";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 401 });
    }

    if (portal === "admin" && !isAdminRole(user.role.name)) {
      const msg = "Access denied. This portal is restricted to authorized administrators.";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 403 });
    }

    resetRateLimit(rlKey);

    // ADMIN PORTAL: keep direct password login into isolated admin session cookie
    if (portal === "admin") {
      const token = await signSessionToken({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.name,
      });

      await writeAuditLog({
        actorId: user.id,
        action: "ADMIN_LOGIN",
        entityType: "USER",
        entityId: user.id,
        ipAddress: ip,
      });

      const cookieOpts = getSessionCookieOptions(request);

      if (isFormSubmit) {
        const response = relativeRedirect(safeNext, 303);
        response.cookies.set(ADMIN_SESSION_COOKIE_NAME, token, cookieOpts);
        return response;
      }

      const response = NextResponse.json({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          companyName: user.companyName,
          role: user.role.name,
        },
      });
      response.cookies.set(ADMIN_SESSION_COOKIE_NAME, token, cookieOpts);
      return response;
    }

    // Direct customer password login while OTP feature flag is disabled
    if (process.env.ENABLE_OTP_VERIFICATION !== "true") {
      const token = await signSessionToken({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.name,
      });

      await writeAuditLog({
        actorId: user.id,
        action: "CUSTOMER_LOGIN",
        entityType: "USER",
        entityId: user.id,
        ipAddress: ip,
      });

      const cookieOpts = getSessionCookieOptions(request);

      if (isFormSubmit) {
        const response = relativeRedirect(safeNext, 303);
        response.cookies.set(SESSION_COOKIE_NAME, token, cookieOpts);
        return response;
      }

      const response = NextResponse.json({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          companyName: user.companyName,
          role: user.role.name,
        },
      });
      response.cookies.set(SESSION_COOKIE_NAME, token, cookieOpts);
      return response;
    }

    // CUSTOMER PORTAL (when ENABLE_OTP_VERIFICATION=true): generate unique OTP on EVERY login & verify before issuing session
    const normalizedPhone = normalizePhoneE164(user.phone);
    const emailRequired = true;
    const smsRequired = Boolean(normalizedPhone);

    const missingMsg = getMissingProviderMessage(emailRequired, smsRequired);
    if (missingMsg) {
      if (isFormSubmit) return redirectOnError(missingMsg);
      return NextResponse.json({ error: missingMsg }, { status: 503 });
    }

    const challengeId = generateChallengeId();
    const emailOtp = generateOtpCode();
    const smsOtp = smsRequired ? generateOtpCode() : null;

    const sendTasks: Array<Promise<{ ok: true } | { ok: false; error: string }>> = [
      sendEmailOtp({
        to: user.email,
        otp: emailOtp,
        purpose: "LOGIN",
        recipientName: user.fullName,
      }),
    ];
    if (smsRequired && normalizedPhone && smsOtp) {
      sendTasks.push(
        sendSmsOtp({
          to: normalizedPhone,
          otp: smsOtp,
          purpose: "LOGIN",
        })
      );
    }

    const results = await Promise.all(sendTasks);
    const emailRes = results[0];
    const smsRes = smsRequired ? results[1] : ({ ok: true } as const);

    if (!emailRes.ok || !smsRes.ok) {
      const parts: string[] = [];
      if (!emailRes.ok) parts.push(`Email: ${emailRes.error}`);
      if (!smsRes.ok) parts.push(`SMS: ${smsRes.error}`);
      const msg = `Could not send login OTP. ${parts.join(" ")}`;
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 503 });
    }

    const now = Date.now();
    const expiresIso = new Date(now + OTP_TTL_MS).toISOString();
    const nowIso = new Date(now).toISOString();

    const challenge = {
      id: challengeId,
      purpose: "LOGIN" as const,
      userId: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: normalizedPhone || "",
      companyName: user.companyName ?? null,
      passwordHash: null,
      nextPath: safeNext,
      emailRequired,
      smsRequired,
      emailVerified: false,
      phoneVerified: !smsRequired,
      emailVerifiedAt: null,
      phoneVerifiedAt: null,
      emailOtpHash: hashOtp(challengeId, "email", emailOtp),
      smsOtpHash: smsRequired && smsOtp ? hashOtp(challengeId, "sms", smsOtp) : null,
      emailExpiresAt: expiresIso,
      smsExpiresAt: smsRequired ? expiresIso : null,
      emailAttempts: 0,
      smsAttempts: 0,
      emailResends: 0,
      smsResends: 0,
      emailLastSentAt: nowIso,
      smsLastSentAt: smsRequired ? nowIso : null,
      consumed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await saveOtpChallenge(challenge);

    if (isFormSubmit) {
      return relativeRedirect(
        `/login?challengeId=${encodeURIComponent(challengeId)}&next=${encodeURIComponent(safeNext)}`,
        303
      );
    }

    return NextResponse.json(
      {
        ...serializeOtpChallengeForClient(challenge),
        message: smsRequired
          ? "Unique login OTP codes have been sent to your registered email and mobile number."
          : "A unique login OTP code has been sent to your registered email address.",
      },
      { status: 202 }
    );
  } catch (error) {
    if (isFormSubmit) {
      const base = portal === "admin" ? "/admin/login" : "/login";
      const msg = isQuotaExceededError(error)
        ? QUOTA_EXHAUSTED_MESSAGE
        : "Login failed. Please try again.";
      return relativeRedirect(`${base}?error=${encodeURIComponent(msg)}`, 303);
    }
    return handleApiError(error);
  }
}
