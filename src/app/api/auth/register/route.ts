import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
  hashPassword,
  signSessionToken,
} from "@/lib/auth";
import { registerSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { notifyAllAdmins } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-utils";
import { isCollectionUsingFallback } from "@/lib/firestore-prisma";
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

function relativeRedirect(path: string, status: 303 = 303): NextResponse {
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "/my-bookings";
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

  try {
    const ip = getClientIp(request);
    let nextPath = "";
    let rawBody: Record<string, string> = {};

    if (isFormSubmit) {
      const fd = await request.formData();
      nextPath = String(fd.get("next") || "");
      rawBody = {
        fullName: String(fd.get("fullName") || ""),
        email: String(fd.get("email") || ""),
        phone: String(fd.get("phone") || ""),
        companyName: String(fd.get("companyName") || ""),
        password: String(fd.get("password") || ""),
      };
    } else {
      const json = await request.json();
      nextPath = String(json?.next || "");
      rawBody = {
        fullName: String(json?.fullName || ""),
        email: String(json?.email || ""),
        phone: String(json?.phone || ""),
        companyName: String(json?.companyName || ""),
        password: String(json?.password || ""),
      };
    }

    const safeNext =
      nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//")
        ? nextPath
        : "/my-bookings";

    const redirectOnError = (message: string) => {
      const sp = new URLSearchParams({ error: message });
      if (safeNext !== "/my-bookings") sp.set("next", safeNext);
      return relativeRedirect(`/register?${sp.toString()}`, 303);
    };

    const rl = checkRateLimit(`register:${ip}`, 20, 15 * 60 * 1000);
    if (!rl.allowed) {
      const msg = `Too many registration attempts. Retry in ${rl.retryAfterSeconds}s.`;
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 429 });
    }

    const parsed = registerSchema.safeParse(rawBody);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Please check all required fields.";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    const data = parsed.data;

    const normalizedPhone = normalizePhoneE164(data.phone);
    if (!normalizedPhone) {
      const msg =
        "Please enter a valid 10-digit mobile number (or include country code, e.g. +919876543210).";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const existing = await prisma.user.findFirst({
      where: { email: { equals: data.email, mode: "insensitive" } },
    });
    if (existing) {
      const msg = "An account with this email already exists.";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 409 });
    }

    if (isCollectionUsingFallback("user")) {
      const msg =
        "New account registration is temporarily paused because the free-tier database read quota was reached. If you already registered, your account is safely saved—please try again after the daily reset (08:00 UTC / 01:30 PM IST).";
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 503 });
    }

    // Direct registration while OTP feature flag is disabled
    if (process.env.ENABLE_OTP_VERIFICATION !== "true") {
      const customerRole = await prisma.role.upsert({
        where: { name: "CUSTOMER" },
        update: {},
        create: { name: "CUSTOMER", description: "Standard customer portal access" },
      });

      const directPasswordHash = await hashPassword(data.password);

      const user = await prisma.user.create({
        data: {
          email: data.email,
          passwordHash: directPasswordHash,
          fullName: data.fullName,
          phone: normalizedPhone,
          companyName: data.companyName || null,
          roleId: customerRole.id,
          isActive: true,
        },
        include: { role: true },
      });

      await notifyAllAdmins({
        type: "NEW_CUSTOMER_REGISTRATION",
        title: "New Customer Registered",
        message: `${user.fullName} (${user.email}) created a new customer account.`,
      });

      await writeAuditLog({
        actorId: user.id,
        action: "CUSTOMER_REGISTERED",
        entityType: "USER",
        entityId: user.id,
        ipAddress: ip,
      });

      const token = await signSessionToken({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.name,
      });

      const cookieOpts = getSessionCookieOptions(request);

      if (isFormSubmit) {
        const response = relativeRedirect(safeNext, 303);
        response.cookies.set(SESSION_COOKIE_NAME, token, cookieOpts);
        return response;
      }

      const response = NextResponse.json(
        {
          user: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            phone: user.phone,
            companyName: user.companyName,
            role: user.role.name,
          },
        },
        { status: 201 }
      );
      response.cookies.set(SESSION_COOKIE_NAME, token, cookieOpts);
      return response;
    }

    // Never bypass OTP or fake delivery if real SMS / SMTP credentials are missing (when ENABLE_OTP_VERIFICATION=true)
    const missingMsg = getMissingProviderMessage(true, true);
    if (missingMsg) {
      if (isFormSubmit) return redirectOnError(missingMsg);
      return NextResponse.json({ error: missingMsg }, { status: 503 });
    }

    const challengeId = generateChallengeId();
    const emailOtp = generateOtpCode();
    const smsOtp = generateOtpCode();

    // Send real OTPs to both email and mobile number before saving challenge
    const [emailRes, smsRes] = await Promise.all([
      sendEmailOtp({
        to: data.email,
        otp: emailOtp,
        purpose: "REGISTER",
        recipientName: data.fullName,
      }),
      sendSmsOtp({
        to: normalizedPhone,
        otp: smsOtp,
        purpose: "REGISTER",
      }),
    ]);

    if (!emailRes.ok || !smsRes.ok) {
      const parts: string[] = [];
      if (!emailRes.ok) parts.push(`Email: ${emailRes.error}`);
      if (!smsRes.ok) parts.push(`SMS: ${smsRes.error}`);
      const msg = `Could not send verification OTP. ${parts.join(" ")}`;
      if (isFormSubmit) return redirectOnError(msg);
      return NextResponse.json({ error: msg }, { status: 503 });
    }

    const passwordHash = await hashPassword(data.password);
    const now = Date.now();
    const expiresIso = new Date(now + OTP_TTL_MS).toISOString();
    const nowIso = new Date(now).toISOString();

    const challenge = {
      id: challengeId,
      purpose: "REGISTER" as const,
      userId: null,
      fullName: data.fullName,
      email: data.email,
      phone: normalizedPhone,
      companyName: data.companyName || null,
      passwordHash,
      nextPath: safeNext,
      emailRequired: true,
      smsRequired: true,
      emailVerified: false,
      phoneVerified: false,
      emailVerifiedAt: null,
      phoneVerifiedAt: null,
      emailOtpHash: hashOtp(challengeId, "email", emailOtp),
      smsOtpHash: hashOtp(challengeId, "sms", smsOtp),
      emailExpiresAt: expiresIso,
      smsExpiresAt: expiresIso,
      emailAttempts: 0,
      smsAttempts: 0,
      emailResends: 0,
      smsResends: 0,
      emailLastSentAt: nowIso,
      smsLastSentAt: nowIso,
      consumed: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await saveOtpChallenge(challenge);

    if (isFormSubmit) {
      return relativeRedirect(
        `/register?challengeId=${encodeURIComponent(challengeId)}&next=${encodeURIComponent(safeNext)}`,
        303
      );
    }

    return NextResponse.json(
      {
        ...serializeOtpChallengeForClient(challenge),
        message: "Unique verification OTP codes have been sent to your email and mobile number.",
      },
      { status: 202 }
    );
  } catch (error) {
    if (isFormSubmit) {
      return relativeRedirect(
        `/register?error=${encodeURIComponent("Registration failed. Please try again.")}`,
        303
      );
    }
    return handleApiError(error);
  }
}
