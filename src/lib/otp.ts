import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { getAdminDb } from "@/lib/firebase-admin";
import { isQuotaExceededError } from "@/lib/firestore-prisma";

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_MAX_RESENDS = 5;

const COLLECTION = "otp_challenges";

export type OtpPurpose = "REGISTER" | "LOGIN";
export type OtpChannel = "email" | "sms";

export interface OtpChallengeRecord {
  id: string;
  purpose: OtpPurpose;
  userId: string | null;
  // Registration payload (only populated when purpose === "REGISTER")
  fullName: string | null;
  email: string;
  phone: string;
  companyName: string | null;
  passwordHash: string | null;
  nextPath: string;
  // Verification requirements & progress
  emailRequired: boolean;
  smsRequired: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  // Hashed OTP values (never store plaintext OTPs)
  emailOtpHash: string | null;
  smsOtpHash: string | null;
  emailExpiresAt: string | null;
  smsExpiresAt: string | null;
  emailAttempts: number;
  smsAttempts: number;
  emailResends: number;
  smsResends: number;
  emailLastSentAt: string | null;
  smsLastSentAt: string | null;
  consumed: boolean;
  createdAt: string;
  updatedAt: string;
}

const g = globalThis as unknown as {
  __ipixelOtpMem?: Map<string, OtpChallengeRecord>;
  __ipixelOtpSecret?: string;
};
if (!g.__ipixelOtpMem) g.__ipixelOtpMem = new Map();

function getOtpSecret(): string {
  if (process.env.OTP_HMAC_SECRET && process.env.OTP_HMAC_SECRET.length >= 16) {
    return process.env.OTP_HMAC_SECRET;
  }
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (!g.__ipixelOtpSecret) {
    g.__ipixelOtpSecret = crypto.randomBytes(32).toString("hex");
  }
  return g.__ipixelOtpSecret;
}

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

export function isTwilioConfigured(): boolean {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID?.trim() &&
      process.env.TWILIO_AUTH_TOKEN?.trim() &&
      process.env.TWILIO_FROM_NUMBER?.trim()
  );
}

export function getOtpProviderStatus() {
  return {
    emailConfigured: isSmtpConfigured(),
    smsConfigured: isTwilioConfigured(),
  };
}

export function getMissingProviderMessage(needEmail: boolean, needSms: boolean): string | null {
  const missing: string[] = [];
  if (needEmail && !isSmtpConfigured()) {
    missing.push("SMTP Email (SMTP_HOST, SMTP_USER, SMTP_PASS)");
  }
  if (needSms && !isTwilioConfigured()) {
    missing.push("Twilio SMS (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER)");
  }
  if (missing.length === 0) return null;
  return `Real OTP verification is not configured yet. Missing credentials: ${missing.join(
    " and "
  )}.`;
}

export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

export function generateChallengeId(): string {
  return `otp_${Date.now().toString(36)}_${crypto.randomBytes(12).toString("hex")}`;
}

export function hashOtp(challengeId: string, channel: OtpChannel, otp: string): string {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(`${challengeId}:${channel}:${otp.trim()}`)
    .digest("hex");
}

export function verifyOtpHash(
  challengeId: string,
  channel: OtpChannel,
  otp: string,
  storedHash: string | null
): boolean {
  if (!storedHash || !/^\d{6}$/.test(otp.trim())) return false;
  const candidate = hashOtp(challengeId, channel, otp);
  const a = Buffer.from(candidate, "hex");
  const b = Buffer.from(storedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Normalize phone numbers into E.164 format.
 * Defaults 10-digit numbers without a country code to +91 (India).
 */
export function normalizePhoneE164(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("<")) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return null;
  if (trimmed.startsWith("+")) {
    return `+${digits}`;
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return `+91${digits.slice(1)}`;
  }
  return `+${digits}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return email;
  if (local.length <= 2) return `${local[0] ?? "*"}***@${domain}`;
  return `${local.slice(0, 2)}${"*".repeat(Math.min(5, local.length - 2))}@${domain}`;
}

export function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "****";
  return `${phone.startsWith("+") ? "+" : ""}${"*".repeat(Math.max(2, digits.length - 4))}${digits.slice(-4)}`;
}

export async function sendEmailOtp({
  to,
  otp,
  purpose,
  recipientName,
}: {
  to: string;
  otp: string;
  purpose: OtpPurpose;
  recipientName?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isSmtpConfigured()) {
    return {
      ok: false,
      error: "SMTP email provider is not configured on the server.",
    };
  }

  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const user = process.env.SMTP_USER!.trim();
  const pass = process.env.SMTP_PASS!.trim();
  const from = (process.env.SMTP_FROM || `Rent Verification <${user}>`).trim();

  const label = purpose === "REGISTER" ? "Account Verification" : "Sign-In Verification";
  const greeting = recipientName ? `Hello ${recipientName},` : "Hello,";

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });

    await transporter.sendMail({
      from,
      to,
      subject: `${otp} is your Rent ${label} Code`,
      text: `${greeting}\n\nYour unique Rent ${label.toLowerCase()} OTP code is: ${otp}\n\nThis code will expire in 10 minutes. Do not share this code with anyone.\n\nIf you did not request this code, please ignore this email.\n\n— Rent`,
      html: `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #d4e8dc; border-radius: 10px; background: #ffffff;">
          <p style="margin: 0 0 8px; font-size: 11px; letter-spacing: 0.14em; text-transform: uppercase; color: #0e7a4d; font-weight: 700;">Rent ${label}</p>
          <h1 style="margin: 0 0 14px; font-size: 22px; color: #07291d;">Verify your email address</h1>
          <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.5; color: #3d594c;">${greeting} Enter the unique 6-digit verification code below to continue:</p>
          <div style="margin: 0 0 20px; padding: 18px; border-radius: 8px; background: #f2f7f4; border: 1px solid #a0cb3a; text-align: center;">
            <span style="font-family: 'Courier New', monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.25em; color: #07291d;">${otp}</span>
          </div>
          <p style="margin: 0 0 8px; font-size: 12.5px; color: #4c695b;">This code expires in <strong>10 minutes</strong>. Never share your OTP with anyone.</p>
          <p style="margin: 0; font-size: 12px; color: #6c8779;">If you did not request this verification, you can safely ignore this email.</p>
        </div>
      `,
    });

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to send email OTP.";
    console.error("[OTP SMTP Error]", msg);
    return {
      ok: false,
      error: "Failed to send verification email via SMTP. Please verify SMTP settings and recipient address.",
    };
  }
}

export async function sendSmsOtp({
  to,
  otp,
  purpose,
}: {
  to: string;
  otp: string;
  purpose: OtpPurpose;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!isTwilioConfigured()) {
    return {
      ok: false,
      error: "Twilio SMS provider is not configured on the server.",
    };
  }

  const normalized = normalizePhoneE164(to);
  if (!normalized) {
    return {
      ok: false,
      error: "Please enter a valid mobile number (e.g., +919876543210).",
    };
  }

  const accountSid = process.env.TWILIO_ACCOUNT_SID!.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN!.trim();
  const fromNumber = process.env.TWILIO_FROM_NUMBER!.trim();
  const action = purpose === "REGISTER" ? "verification" : "login";
  const body = `Your Rent ${action} OTP is ${otp}. Valid for 10 minutes. Do not share this code with anyone.`;

  try {
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
    const authHeader = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
    const params = new URLSearchParams({
      To: normalized,
      From: fromNumber,
      Body: body,
    });

    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { message?: string; code?: number };
      console.error("[OTP Twilio Error]", res.status, errData.code, errData.message);
      return {
        ok: false,
        error: errData.message || `SMS delivery failed (${res.status}).`,
      };
    }

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error sending SMS OTP.";
    console.error("[OTP Twilio Exception]", msg);
    return {
      ok: false,
      error: "Failed to reach Twilio SMS service. Please try again.",
    };
  }
}

export async function saveOtpChallenge(record: OtpChallengeRecord): Promise<void> {
  const next: OtpChallengeRecord = {
    ...record,
    updatedAt: new Date().toISOString(),
  };
  g.__ipixelOtpMem!.set(next.id, next);
  try {
    await getAdminDb().collection(COLLECTION).doc(next.id).set(next);
  } catch (err) {
    if (isQuotaExceededError(err)) {
      console.warn("[OTP Store] Firestore write quota hit; keeping challenge in memory.");
      return;
    }
    throw err;
  }
}

export async function getOtpChallenge(id: string): Promise<OtpChallengeRecord | null> {
  const mem = g.__ipixelOtpMem!.get(id);
  if (mem) return mem;
  try {
    const snap = await getAdminDb().collection(COLLECTION).doc(id).get();
    if (!snap.exists) return null;
    const data = snap.data() as OtpChallengeRecord;
    g.__ipixelOtpMem!.set(id, data);
    return data;
  } catch (err) {
    if (isQuotaExceededError(err)) {
      return null;
    }
    throw err;
  }
}

export async function deleteOtpChallenge(id: string): Promise<void> {
  g.__ipixelOtpMem!.delete(id);
  try {
    await getAdminDb().collection(COLLECTION).doc(id).delete();
  } catch {
    // Best-effort cleanup
  }
}

export function serializeOtpChallengeForClient(ch: OtpChallengeRecord) {
  return {
    otpRequired: true as const,
    challengeId: ch.id,
    purpose: ch.purpose,
    maskedEmail: maskEmail(ch.email),
    maskedPhone: ch.smsRequired ? maskPhone(ch.phone) : null,
    emailRequired: ch.emailRequired,
    smsRequired: ch.smsRequired,
    emailVerified: ch.emailVerified,
    phoneVerified: ch.phoneVerified,
    emailExpiresAt: ch.emailExpiresAt,
    smsExpiresAt: ch.smsExpiresAt,
    resendCooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    nextPath: ch.nextPath,
  };
}
