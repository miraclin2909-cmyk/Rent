"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PasswordInput } from "@/components/PasswordInput";
import { useAuth } from "@/components/AuthProvider";
import {
  OtpVerificationStep,
  type OtpChallengeState,
} from "@/components/OtpVerificationStep";

export function RegisterClient({
  initialNext = "/my-bookings",
  initialError = null,
}: {
  initialNext?: string;
  initialError?: string | null;
}) {
  const { refresh } = useAuth();
  const safeNext =
    initialNext && initialNext.startsWith("/") && !initialNext.startsWith("//")
      ? initialNext
      : "/my-bookings";

  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    companyName: "",
    password: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...form, next: safeNext }),
      });

      const contentType = res.headers.get("content-type") || "";
      const data = contentType.includes("application/json")
        ? await res.json()
        : { error: `Unexpected server response (${res.status}).` };

      if (!res.ok) {
        const msg = data.error || "Unable to register account.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      if (data.otpRequired && data.challengeId) {
        setOtpChallenge(data as OtpChallengeState);
        toast.success(data.message || "OTP codes sent to your email and mobile number.");
        return;
      }

      await refresh();
      toast.success("Account created successfully!");
      window.location.assign(safeNext);
    } catch {
      const msg = "Unable to reach the registration server. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-14">
        <div className="corner-card rounded-md p-8 sm:p-10 w-full max-w-md bg-white">
          {otpChallenge ? (
            <OtpVerificationStep
              initialChallenge={otpChallenge}
              onCancel={() => {
                setOtpChallenge(null);
                setErrorMsg(null);
              }}
              onVerified={async (target) => {
                await refresh();
                window.location.assign(target || safeNext);
              }}
            />
          ) : (
            <>
          <div className="w-10 h-10 rounded-md bg-[#5fd194]/25 text-[#0f4d32] flex items-center justify-center mb-5">
            <UserPlus className="w-5 h-5" />
          </div>
          <h1 className="text-[26px] font-semibold text-[#0b2e22]">Create Account</h1>
          <p className="text-[14px] text-[#3d594c] mt-1 mb-6">
            Register to submit purchase or rental requests and track fulfilment updates.
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-md border border-red-200 bg-red-50 text-red-800 text-[13px] flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form
            method="POST"
            action="/api/auth/register"
            onSubmit={handleSubmit}
            className="space-y-4"
          >
            <input type="hidden" name="next" value={safeNext} />
            <div>
              <label htmlFor="reg-name" className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Full Name *
              </label>
              <input
                id="reg-name"
                name="fullName"
                type="text"
                autoComplete="name"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="reg-email" className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Email Address *
              </label>
              <input
                id="reg-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="reg-phone" className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Phone Number *
              </label>
              <input
                id="reg-phone"
                name="phone"
                type="tel"
                autoComplete="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="input-field"
                placeholder="+91 00000 00000"
              />
            </div>
            <div>
              <label htmlFor="reg-company" className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Company / Organization (optional)
              </label>
              <input
                id="reg-company"
                name="companyName"
                type="text"
                autoComplete="organization"
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label htmlFor="reg-password" className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Password * (min 8 characters)
              </label>
              <PasswordInput
                id="reg-password"
                name="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="input-field"
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full !py-3 mt-2">
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Create Account
            </button>
          </form>

          <p className="mt-6 pt-5 border-t border-black/10 text-[13px] text-[#3d594c]">
            Already have an account?{" "}
            <Link
              href={`/login?next=${encodeURIComponent(safeNext)}`}
              prefetch={false}
              className="font-semibold text-[#0b2e22] underline underline-offset-2 hover:text-[#136c45]"
            >
              Sign in
            </Link>
          </p>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
