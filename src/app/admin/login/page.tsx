"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, ShieldCheck, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { BrandLogo } from "@/components/BrandLogo";
import { BackButton } from "@/components/BackButton";
import { PasswordInput } from "@/components/PasswordInput";

export default function AdminLoginPage() {
  const [safeNext, setSafeNext] = useState("/admin/dashboard");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextUrl = params.get("next");
    if (nextUrl && nextUrl.startsWith("/admin") && nextUrl !== "/admin/login") {
      setSafeNext(nextUrl);
    }
    const err = params.get("error");
    if (err) setErrorMsg(err);
  }, []);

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
          portal: "admin",
        }),
      });

      const contentType = res.headers.get("content-type") || "";
      const data = contentType.includes("application/json")
        ? await res.json()
        : { error: `Unexpected server response (${res.status}).` };

      if (!res.ok) {
        const msg = data.error || "Administrator login failed.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      toast.success("Signed in to Admin Console.");
      window.location.assign(safeNext);
    } catch {
      const msg = "Unable to reach the authentication server. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="admin-theme min-h-screen admin-navy-bg flex flex-col items-center justify-center px-4 py-12 relative overflow-hidden">
      <div className="absolute inset-0 admin-navy-grid" />
      <div className="absolute -top-32 -right-32 w-[480px] h-[480px] rounded-full bg-[#dfc18b]/20 blur-[120px] pointer-events-none animate-aurora-b" />
      <div className="absolute -bottom-32 -left-32 w-[460px] h-[460px] rounded-full bg-[#244a7a]/35 blur-[120px] pointer-events-none animate-aurora-a" />
      <div
        aria-hidden="true"
        className="absolute inset-y-0 w-[260px] bg-gradient-to-r from-transparent via-[#dfc18b]/[0.08] to-transparent pointer-events-none animate-hero-beam"
      />
      <div className="absolute top-5 left-5 sm:top-6 sm:left-6 z-10">
        <BackButton fallbackHref="/" label="Back" variant="dark" />
      </div>
      <div className="mb-8 relative z-10 animate-fade-up">
        <BrandLogo inverted variant="sand" subtitle="administrator portal" size="lg" />
      </div>

      <div
        className="relative z-10 w-full max-w-md bg-[#fffdf9]/96 backdrop-blur-xl rounded-xl p-8 sm:p-10 border border-[#dfc18b]/45 shadow-2xl shadow-[#030912]/60 animate-fade-up"
        style={{ animationDelay: "80ms" }}
      >
        <div className="h-1 w-full bg-gradient-to-r from-[#0b192c] via-[#dfc18b] to-[#1d406b] rounded-full mb-6" />
        <div className="w-11 h-11 rounded-lg bg-gradient-to-br from-[#dfc18b]/35 to-[#0b192c]/10 text-[#0b192c] border border-[#c69c53]/30 flex items-center justify-center mb-4">
          <ShieldCheck className="w-5 h-5" />
        </div>
        <h1 className="text-[24px] font-semibold text-[#0b192c]">Admin Sign In</h1>
        <p className="text-[13px] text-[#3e5268] mt-1 mb-6">
          Restricted to authorized administrators. Customer accounts are denied access.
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
          <input type="hidden" name="portal" value="admin" />
          <input type="hidden" name="next" value={safeNext} />
          <div>
            <label
              htmlFor="admin-email"
              className="block text-[12px] font-medium text-[#1e324a] mb-1"
            >
              Administrator Email
            </label>
            <input
              id="admin-email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field"
              placeholder="admin@example.com"
            />
          </div>
          <div>
            <label
              htmlFor="admin-password"
              className="block text-[12px] font-medium text-[#1e324a] mb-1"
            >
              Password
            </label>
            <PasswordInput
              id="admin-password"
              name="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field"
              placeholder="••••••••"
            />
          </div>
          <button type="submit" disabled={submitting} className="btn-primary w-full !py-3">
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            Sign In to Admin Console
          </button>
        </form>

        <p className="mt-6 pt-5 border-t border-black/10 text-[12px] text-[#5c6e82] text-center">
          <Link href="/" prefetch={false} className="underline hover:text-[#0b192c]">
            ← Return to Customer Website
          </Link>
        </p>
      </div>
    </div>
  );
}
