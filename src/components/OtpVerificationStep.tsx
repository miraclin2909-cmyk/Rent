"use client";

import { useEffect, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Mail,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";

export interface OtpChallengeState {
  challengeId: string;
  purpose: "REGISTER" | "LOGIN";
  maskedEmail: string;
  maskedPhone: string | null;
  emailRequired: boolean;
  smsRequired: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  resendCooldownSeconds: number;
  nextPath: string;
}

export function OtpVerificationStep({
  initialChallenge,
  onVerified,
  onCancel,
}: {
  initialChallenge: OtpChallengeState;
  onVerified: (nextPath: string) => Promise<void> | void;
  onCancel: () => void;
}) {
  const [challenge, setChallenge] = useState<OtpChallengeState>(initialChallenge);
  const [emailOtp, setEmailOtp] = useState("");
  const [smsOtp, setSmsOtp] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [resendingChannel, setResendingChannel] = useState<"email" | "sms" | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [emailCooldown, setEmailCooldown] = useState(initialChallenge.resendCooldownSeconds || 45);
  const [smsCooldown, setSmsCooldown] = useState(initialChallenge.resendCooldownSeconds || 45);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setEmailCooldown((v) => (v > 0 ? v - 1 : 0));
      setSmsCooldown((v) => (v > 0 ? v - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    const payload: { challengeId: string; emailOtp?: string; smsOtp?: string } = {
      challengeId: challenge.challengeId,
    };
    if (challenge.emailRequired && !challenge.emailVerified) {
      if (emailOtp.length !== 6) {
        setErrorMsg("Please enter the 6-digit OTP sent to your email.");
        return;
      }
      payload.emailOtp = emailOtp;
    }
    if (challenge.smsRequired && !challenge.phoneVerified) {
      if (smsOtp.length !== 6) {
        setErrorMsg("Please enter the 6-digit OTP sent to your mobile number.");
        return;
      }
      payload.smsOtp = smsOtp;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (typeof data.emailVerified === "boolean" || typeof data.phoneVerified === "boolean") {
        setChallenge((prev) => ({
          ...prev,
          emailVerified: data.emailVerified ?? prev.emailVerified,
          phoneVerified: data.phoneVerified ?? prev.phoneVerified,
        }));
      }

      if (!res.ok) {
        const msg = data.error || "Verification failed. Please check your OTP code(s).";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      if (data.completed) {
        toast.success(
          challenge.purpose === "REGISTER"
            ? "Email and mobile verified! Account created."
            : "OTP verified! Signing you in..."
        );
        await onVerified(data.nextPath || challenge.nextPath);
        return;
      }

      setInfoMsg(data.message || "Partial verification complete. Please verify the remaining code.");
    } catch {
      const msg = "Network error while verifying OTP. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend(channel: "email" | "sms") {
    setErrorMsg(null);
    setInfoMsg(null);
    setResendingChannel(channel);
    try {
      const res = await fetch("/api/auth/otp/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ challengeId: challenge.challengeId, channel }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || `Could not resend ${channel.toUpperCase()} OTP.`;
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      if (channel === "email") {
        setEmailOtp("");
        setEmailCooldown(data.resendCooldownSeconds || 45);
      } else {
        setSmsOtp("");
        setSmsCooldown(data.resendCooldownSeconds || 45);
      }
      const msg =
        data.message ||
        `A new unique OTP has been sent to your ${channel === "email" ? "email" : "mobile number"}.`;
      setInfoMsg(msg);
      toast.success(msg);
    } catch {
      const msg = "Network error while resending OTP.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setResendingChannel(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3">
        <div className="w-10 h-10 rounded-md bg-[#5fd194]/25 text-[#0f4d32] flex items-center justify-center shrink-0">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-[24px] font-semibold text-[#0b2e22]">
            {challenge.purpose === "REGISTER" ? "Verify Email & Mobile" : "Two-Step OTP Verification"}
          </h1>
          <p className="text-[13.5px] text-[#3d594c] mt-0.5">
            Enter the unique 6-digit OTP code(s) sent to your registered contact details. Valid for
            10 minutes.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-md border border-red-200 bg-red-50 text-red-800 text-[13px] flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {infoMsg && (
        <div
          role="status"
          className="p-3 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900 text-[13px] flex items-start gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
          <span>{infoMsg}</span>
        </div>
      )}

      <form onSubmit={handleVerify} className="space-y-4">
        {challenge.emailRequired && (
          <div className="rounded-md border border-[#0e7a4d]/20 bg-[#f6fbf8] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="otp-email"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0b2e22]"
              >
                <Mail className="w-4 h-4 text-[#0e7a4d]" />
                Email OTP
              </label>
              {challenge.emailVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified
                </span>
              ) : (
                <span className="text-[11.5px] text-[#4c695b] font-mono">
                  {challenge.maskedEmail}
                </span>
              )}
            </div>

            {!challenge.emailVerified && (
              <>
                <input
                  id="otp-email"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={emailOtp}
                  onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="input-field font-mono text-[18px] tracking-[0.35em] text-center bg-white"
                  placeholder="000000"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={emailCooldown > 0 || resendingChannel !== null}
                    onClick={() => handleResend("email")}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0e7a4d] hover:underline disabled:text-[#6c8779] disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                  >
                    {resendingChannel === "email" ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    {emailCooldown > 0 ? `Resend Email OTP in ${emailCooldown}s` : "Resend Email OTP"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {challenge.smsRequired && (
          <div className="rounded-md border border-[#0e7a4d]/20 bg-[#f6fbf8] p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="otp-sms"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0b2e22]"
              >
                <Smartphone className="w-4 h-4 text-[#0e7a4d]" />
                Mobile SMS OTP
              </label>
              {challenge.phoneVerified ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300">
                  <CheckCircle2 className="w-3 h-3" />
                  Verified
                </span>
              ) : (
                <span className="text-[11.5px] text-[#4c695b] font-mono">
                  {challenge.maskedPhone}
                </span>
              )}
            </div>

            {!challenge.phoneVerified && (
              <>
                <input
                  id="otp-sms"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={smsOtp}
                  onChange={(e) => setSmsOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="input-field font-mono text-[18px] tracking-[0.35em] text-center bg-white"
                  placeholder="000000"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={smsCooldown > 0 || resendingChannel !== null}
                    onClick={() => handleResend("sms")}
                    className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0e7a4d] hover:underline disabled:text-[#6c8779] disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                  >
                    {resendingChannel === "sms" ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3 h-3" />
                    )}
                    {smsCooldown > 0 ? `Resend SMS OTP in ${smsCooldown}s` : "Resend SMS OTP"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        <button type="submit" disabled={submitting} className="btn-primary w-full !py-3">
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {challenge.purpose === "REGISTER" ? "Verify & Create Account" : "Verify & Sign In"}
        </button>
      </form>

      <button
        type="button"
        onClick={onCancel}
        disabled={submitting}
        className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#3d594c] hover:text-[#0b2e22] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back and edit details
      </button>
    </div>
  );
}
