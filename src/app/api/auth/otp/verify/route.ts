import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE_NAME,
  getSessionCookieOptions,
  signSessionToken,
} from "@/lib/auth";
import { notifyAllAdmins } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";
import {
  OTP_MAX_ATTEMPTS,
  getOtpChallenge,
  saveOtpChallenge,
  serializeOtpChallengeForClient,
  verifyOtpHash,
} from "@/lib/otp";

const verifySchema = z.object({
  challengeId: z.string().min(8),
  emailOtp: z.string().trim().optional().or(z.literal("")),
  smsOtp: z.string().trim().optional().or(z.literal("")),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const body = await request.json();
    const data = verifySchema.parse(body);

    const rl = checkRateLimit(`otp-verify:${ip}:${data.challengeId}`, 30, 10 * 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many verification attempts. Retry in ${rl.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const challenge = await getOtpChallenge(data.challengeId);
    if (!challenge || challenge.consumed) {
      return NextResponse.json(
        { error: "Verification session expired or already used. Please start again." },
        { status: 404 }
      );
    }

    const now = Date.now();
    const next = { ...challenge };
    let verifiedAnyNow = false;
    const errors: string[] = [];

    // Verify Email OTP if provided and not already verified
    if (next.emailRequired && !next.emailVerified && data.emailOtp) {
      const code = data.emailOtp.replace(/\D/g, "");
      if (next.emailAttempts >= OTP_MAX_ATTEMPTS) {
        errors.push("Maximum email OTP attempts exceeded. Please resend a new email code.");
      } else if (!next.emailExpiresAt || now > new Date(next.emailExpiresAt).getTime()) {
        errors.push("Email OTP has expired. Please resend a new email code.");
      } else if (verifyOtpHash(next.id, "email", code, next.emailOtpHash)) {
        next.emailVerified = true;
        next.emailVerifiedAt = new Date().toISOString();
        next.emailOtpHash = null;
        verifiedAnyNow = true;
      } else {
        next.emailAttempts += 1;
        const left = Math.max(0, OTP_MAX_ATTEMPTS - next.emailAttempts);
        errors.push(
          left > 0
            ? `Invalid email OTP. ${left} attempt(s) remaining.`
            : "Invalid email OTP. Maximum attempts reached—please resend a new code."
        );
      }
    }

    // Verify SMS OTP if provided and not already verified
    if (next.smsRequired && !next.phoneVerified && data.smsOtp) {
      const code = data.smsOtp.replace(/\D/g, "");
      if (next.smsAttempts >= OTP_MAX_ATTEMPTS) {
        errors.push("Maximum mobile OTP attempts exceeded. Please resend a new SMS code.");
      } else if (!next.smsExpiresAt || now > new Date(next.smsExpiresAt).getTime()) {
        errors.push("Mobile OTP has expired. Please resend a new SMS code.");
      } else if (verifyOtpHash(next.id, "sms", code, next.smsOtpHash)) {
        next.phoneVerified = true;
        next.phoneVerifiedAt = new Date().toISOString();
        next.smsOtpHash = null;
        verifiedAnyNow = true;
      } else {
        next.smsAttempts += 1;
        const left = Math.max(0, OTP_MAX_ATTEMPTS - next.smsAttempts);
        errors.push(
          left > 0
            ? `Invalid mobile OTP. ${left} attempt(s) remaining.`
            : "Invalid mobile OTP. Maximum attempts reached—please resend a new code."
        );
      }
    }

    await saveOtpChallenge(next);

    if (!data.emailOtp && !data.smsOtp) {
      return NextResponse.json(
        { error: "Please enter the 6-digit OTP code(s) sent to you." },
        { status: 400 }
      );
    }

    const emailDone = !next.emailRequired || next.emailVerified;
    const smsDone = !next.smsRequired || next.phoneVerified;

    if (errors.length > 0 && !(emailDone && smsDone)) {
      return NextResponse.json(
        {
          error: errors.join(" "),
          completed: false,
          emailVerified: next.emailVerified,
          phoneVerified: next.phoneVerified,
          verifiedAnyNow,
        },
        { status: 400 }
      );
    }

    // Partial progress (e.g., email verified, still awaiting mobile OTP)
    if (!emailDone || !smsDone) {
      return NextResponse.json({
        completed: false,
        ...serializeOtpChallengeForClient(next),
        message: next.emailVerified && !next.phoneVerified
          ? "Email verified! Now enter the mobile SMS OTP."
          : "Mobile number verified! Now enter the email OTP.",
      });
    }

    // ALL REQUIRED CHANNELS VERIFIED — consume challenge (one-time use)
    next.consumed = true;
    await saveOtpChallenge(next);

    const cookieOpts = getSessionCookieOptions(request);

    if (next.purpose === "REGISTER") {
      // Double check duplicate email before finalizing registration
      const existing = await prisma.user.findFirst({
        where: { email: { equals: next.email, mode: "insensitive" } },
      });
      if (existing) {
        return NextResponse.json(
          { error: "An account with this email already exists. Please sign in instead." },
          { status: 409 }
        );
      }

      const customerRole = await prisma.role.upsert({
        where: { name: "CUSTOMER" },
        update: {},
        create: { name: "CUSTOMER", description: "Standard customer portal access" },
      });

      const user = await prisma.user.create({
        data: {
          email: next.email,
          passwordHash: next.passwordHash!,
          fullName: next.fullName || next.email,
          phone: next.phone,
          companyName: next.companyName || null,
          roleId: customerRole.id,
          isActive: true,
          emailVerified: true,
          phoneVerified: true,
          emailVerifiedAt: next.emailVerifiedAt ? new Date(next.emailVerifiedAt) : new Date(),
          phoneVerifiedAt: next.phoneVerifiedAt ? new Date(next.phoneVerifiedAt) : new Date(),
        } as Parameters<typeof prisma.user.create>[0]["data"],
        include: { role: true },
      });

      await Promise.allSettled([
        notifyAllAdmins({
          type: "NEW_CUSTOMER_REGISTRATION",
          title: "New Verified Customer Registered",
          message: `${user.fullName} (${user.email}, ${next.phone}) verified their email and mobile number via OTP and registered.`,
        }),
        writeAuditLog({
          actorId: user.id,
          action: "CUSTOMER_REGISTERED_OTP_VERIFIED",
          entityType: "USER",
          entityId: user.id,
          ipAddress: ip,
        }),
      ]);

      const token = await signSessionToken({
        userId: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.name,
      });

      const response = NextResponse.json(
        {
          completed: true,
          nextPath: next.nextPath || "/my-bookings",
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

    // LOGIN completion
    if (!next.userId) {
      return NextResponse.json({ error: "Invalid login verification session." }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: next.userId },
      include: { role: true },
    });
    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Account not found or inactive." }, { status: 401 });
    }

    // Persist verification timestamps on the user record
    await prisma.user
      .update({
        where: { id: user.id },
        data: {
          ...(next.emailVerified ? { emailVerified: true, emailVerifiedAt: new Date() } : {}),
          ...(next.phoneVerified ? { phoneVerified: true, phoneVerifiedAt: new Date() } : {}),
        } as Parameters<typeof prisma.user.update>[0]["data"],
      })
      .catch(() => {});

    await writeAuditLog({
      actorId: user.id,
      action: "CUSTOMER_LOGIN_OTP_VERIFIED",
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

    const response = NextResponse.json({
      completed: true,
      nextPath: next.nextPath || "/",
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
  } catch (error) {
    return handleApiError(error);
  }
}
