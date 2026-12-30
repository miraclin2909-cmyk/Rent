import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";
import {
  OTP_MAX_RESENDS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  generateOtpCode,
  getOtpChallenge,
  hashOtp,
  saveOtpChallenge,
  sendEmailOtp,
  sendSmsOtp,
  serializeOtpChallengeForClient,
} from "@/lib/otp";

const resendSchema = z.object({
  challengeId: z.string().min(8),
  channel: z.enum(["email", "sms"]),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const body = await request.json();
    const data = resendSchema.parse(body);

    const rl = checkRateLimit(
      `otp-resend:${ip}:${data.challengeId}:${data.channel}`,
      10,
      15 * 60 * 1000
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many resend requests. Please wait ${rl.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const challenge = await getOtpChallenge(data.challengeId);
    if (!challenge || challenge.consumed) {
      return NextResponse.json(
        { error: "Verification session expired. Please start again." },
        { status: 404 }
      );
    }

    const now = Date.now();
    const next = { ...challenge };

    if (data.channel === "email") {
      if (!next.emailRequired) {
        return NextResponse.json({ error: "Email OTP is not required for this session." }, { status: 400 });
      }
      if (next.emailVerified) {
        return NextResponse.json({ error: "Email is already verified." }, { status: 400 });
      }
      if (next.emailResends >= OTP_MAX_RESENDS) {
        return NextResponse.json(
          { error: "Maximum email OTP resend limit reached. Please start again." },
          { status: 429 }
        );
      }
      if (next.emailLastSentAt) {
        const elapsed = now - new Date(next.emailLastSentAt).getTime();
        if (elapsed < OTP_RESEND_COOLDOWN_MS) {
          const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
          return NextResponse.json(
            { error: `Please wait ${waitSec}s before requesting another email OTP.` },
            { status: 429 }
          );
        }
      }

      const freshOtp = generateOtpCode();
      const sendRes = await sendEmailOtp({
        to: next.email,
        otp: freshOtp,
        purpose: next.purpose,
        recipientName: next.fullName,
      });
      if (!sendRes.ok) {
        return NextResponse.json({ error: sendRes.error }, { status: 503 });
      }

      next.emailOtpHash = hashOtp(next.id, "email", freshOtp);
      next.emailExpiresAt = new Date(now + OTP_TTL_MS).toISOString();
      next.emailLastSentAt = new Date(now).toISOString();
      next.emailAttempts = 0;
      next.emailResends += 1;
      await saveOtpChallenge(next);

      return NextResponse.json({
        ...serializeOtpChallengeForClient(next),
        message: "A new unique OTP has been sent to your email address.",
      });
    }

    // SMS resend
    if (!next.smsRequired) {
      return NextResponse.json({ error: "Mobile SMS OTP is not required for this session." }, { status: 400 });
    }
    if (next.phoneVerified) {
      return NextResponse.json({ error: "Mobile number is already verified." }, { status: 400 });
    }
    if (next.smsResends >= OTP_MAX_RESENDS) {
      return NextResponse.json(
        { error: "Maximum mobile OTP resend limit reached. Please start again." },
        { status: 429 }
      );
    }
    if (next.smsLastSentAt) {
      const elapsed = now - new Date(next.smsLastSentAt).getTime();
      if (elapsed < OTP_RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
        return NextResponse.json(
          { error: `Please wait ${waitSec}s before requesting another SMS OTP.` },
          { status: 429 }
        );
      }
    }

    const freshOtp = generateOtpCode();
    const sendRes = await sendSmsOtp({
      to: next.phone,
      otp: freshOtp,
      purpose: next.purpose,
    });
    if (!sendRes.ok) {
      return NextResponse.json({ error: sendRes.error }, { status: 503 });
    }

    next.smsOtpHash = hashOtp(next.id, "sms", freshOtp);
    next.smsExpiresAt = new Date(now + OTP_TTL_MS).toISOString();
    next.smsLastSentAt = new Date(now).toISOString();
    next.smsAttempts = 0;
    next.smsResends += 1;
    await saveOtpChallenge(next);

    return NextResponse.json({
      ...serializeOtpChallengeForClient(next),
      message: "A new unique OTP has been sent to your registered mobile number.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
