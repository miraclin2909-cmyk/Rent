"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PasswordInput } from "@/components/PasswordInput";
import { useAuth } from "@/components/AuthProvider";
import {
  OtpVerificationStep,
  type OtpChallengeState,
} from "@/components/OtpVerificationStep";

export function LoginClient({
  initialNext = "/",
  initialError = null,
}: {
  initialNext?: string;
  initialError?: string | null;
}) {
  const { refresh } = useAuth();
  const safeNext =
    initialNext && initialNext.startsWith("/") && !initialNext.startsWith("//")
      ? initialNext
      : "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError);
  const [submitting, setSubmitting] = useState(false);
  const [otpChallenge, setOtpChallenge] = useState<OtpChallengeState | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: email.trim(),
          password,
          portal: "customer",
          next: safeNext,
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      const data = contentType.includes("application/json")
        ? await res.json()
        : { error: `Unexpected server response (${res.status}).` };

      if (!res.ok) {
        const msg = data.error || "Invalid email or password.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      if (data.otpRequired && data.challengeId) {
        setOtpChallenge(data as OtpChallengeState);
        toast.success(data.message || "Unique login OTP sent.");
        return;
      }

      await refresh();
      toast.success("Welcome back!");
      window.location.assign(safeNext);
    } catch {
      const msg = "Unable to reach the sign-in server. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center px-4 py-16">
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
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-[26px] font-semibold text-[#0b2e22]">Customer Sign In</h1>
          <p className="text-[14px] text-[#3d594c] mt-1 mb-6">
            Sign in to request purchases or rentals and track verification status.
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
            action="/api/auth/login"
            onSubmit={handleSubmit}
            className="space-y-4"
          >
            <input type="hidden" name="portal" value="customer" />
            <input type="hidden" name="next" value={safeNext} />
            <div>
              <label
                htmlFor="customer-email"
                className="block text-[12px] font-medium text-[#1d3c30] mb-1"
              >
                Email Address
              </label>
              <input
                id="customer-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
                placeholder="customer@example.com"
              />
            </div>
            <div>
              <label
                htmlFor="customer-password"
                className="block text-[12px] font-medium text-[#1d3c30] mb-1"
              >
                Password
              </label>
              <PasswordInput
                id="customer-password"
                name="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="input-field"
                placeholder="••••••••"
              />
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full !py-3 mt-2">
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Sign In
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-black/10 text-[13px] text-[#3d594c]">
            <p>
              New customer?{" "}
              <Link
                href={`/register?next=${encodeURIComponent(safeNext)}`}
                prefetch={false}
                className="font-semibold text-[#0b2e22] underline underline-offset-2 hover:text-[#136c45]"
              >
                Create an account
              </Link>
            </p>
          </div>
            </>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
