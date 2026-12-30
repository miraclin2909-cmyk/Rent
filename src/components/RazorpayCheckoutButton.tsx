"use client";

import { useEffect, useState } from "react";
import { CreditCard, Loader2, ShieldCheck, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/format";
import type { PaymentPlan } from "@/lib/payment-options";

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, cb: (resp: Record<string, unknown>) => void) => void;
    };
  }
}

interface RazorpayPublicConfig {
  enabled: boolean;
  isTestMode: boolean;
  keyId: string | null;
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") {
      resolve(false);
      return;
    }
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function RazorpayCheckoutButton({
  bookingId,
  requestCode,
  paymentPlan,
  amountInr,
  planLabel,
  onSuccess,
  onError,
}: {
  bookingId: string;
  requestCode: string;
  paymentPlan: PaymentPlan;
  amountInr: number;
  planLabel: string;
  onSuccess: (message: string) => Promise<void> | void;
  onError?: (message: string) => void;
}) {
  const [config, setConfig] = useState<RazorpayPublicConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/payments/razorpay/config", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setConfig(
          data ?? {
            enabled: false,
            isTestMode: false,
            keyId: null,
          }
        );
      })
      .catch(() => {
        if (!active) return;
        setConfig({ enabled: false, isTestMode: false, keyId: null });
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handlePay() {
    setPaying(true);
    try {
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        const msg = "Could not load Razorpay Checkout SDK. Please check your connection.";
        onError?.(msg);
        toast.error(msg);
        setPaying(false);
        return;
      }

      // 1. Create authoritative Razorpay order on server
      const orderRes = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/razorpay/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ paymentPlan }),
      });
      const orderData = await orderRes.json().catch(() => ({}));
      if (!orderRes.ok || !orderData?.orderId) {
        const msg = orderData?.error || "Could not start Razorpay checkout.";
        onError?.(msg);
        toast.error(msg);
        setPaying(false);
        return;
      }

      // 2. Open Razorpay Checkout modal
      const options: Record<string, unknown> = {
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency || "INR",
        name: "Rent",
        description: `${planLabel} — ${requestCode}${orderData.isTestMode ? " (Test Mode)" : ""}`,
        order_id: orderData.orderId,
        prefill: orderData.prefill ?? {},
        notes: {
          bookingId,
          requestCode,
          paymentPlan: orderData.paymentPlan,
        },
        theme: {
          color: "#0b2e22",
        },
        modal: {
          ondismiss: () => {
            setPaying(false);
            toast.info("Razorpay checkout closed.");
          },
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch(
              `/api/bookings/${encodeURIComponent(bookingId)}/razorpay/verify`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
                body: JSON.stringify({
                  razorpay_order_id: response.razorpay_order_id,
                  razorpay_payment_id: response.razorpay_payment_id,
                  razorpay_signature: response.razorpay_signature,
                  paymentPlan: orderData.paymentPlan,
                }),
              }
            );
            const verifyData = await verifyRes.json().catch(() => ({}));
            if (!verifyRes.ok) {
              const msg =
                verifyData?.error ||
                "Payment signature verification failed. Please contact support.";
              onError?.(msg);
              toast.error(msg);
              return;
            }
            const msg =
              verifyData?.message ||
              "Payment verified via Razorpay! Your booking has been updated.";
            toast.success(msg);
            await onSuccess(msg);
          } catch {
            const msg = "Network error verifying Razorpay payment.";
            onError?.(msg);
            toast.error(msg);
          } finally {
            setPaying(false);
          }
        },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", (resp: Record<string, unknown>) => {
        const errObj = resp?.error as { description?: string } | undefined;
        const msg = errObj?.description || "Razorpay payment failed. Please try again.";
        onError?.(msg);
        toast.error(msg);
        setPaying(false);
      });
      rzp.open();
    } catch {
      const msg = "Unable to launch Razorpay Checkout.";
      onError?.(msg);
      toast.error(msg);
      setPaying(false);
    }
  }

  if (loadingConfig) {
    return null;
  }

  if (!config?.enabled) {
    return (
      <div className="rounded-md border border-amber-200 bg-amber-50/70 p-4 text-[12.5px] text-amber-950 flex items-start gap-2.5">
        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold">Razorpay Test Mode Ready (Awaiting API Keys)</p>
          <p className="text-amber-900/90 mt-0.5">
            Online instant checkout is wired up and waiting for{" "}
            <code className="font-mono text-[11.5px]">RAZORPAY_KEY_ID</code> (
            <code className="font-mono text-[11.5px]">rzp_test_...</code>) and{" "}
            <code className="font-mono text-[11.5px]">RAZORPAY_KEY_SECRET</code>. You can still
            submit a manual payment reference below.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-md border border-[#0b2e22]/15 bg-[#f2f7f4] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#136c45] shrink-0" />
          <p className="text-[13.5px] font-semibold text-[#0b2e22]">
            Instant Online Payment via Razorpay
          </p>
          {config.isTestMode && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wider bg-amber-100 text-amber-900 border border-amber-300">
              Test Mode
            </span>
          )}
        </div>
        <span className="text-[12px] text-[#3d594c]">UPI · Cards · Net Banking · Wallets</span>
      </div>

      <p className="text-[12px] text-[#3d594c]">
        {config.isTestMode
          ? "Trial checkout powered by Razorpay Test Mode — no real money will be charged. Payment signature is verified securely on the server."
          : "Secure checkout powered by Razorpay. Payment is verified cryptographically on the server before confirming your booking."}
      </p>

      <button
        type="button"
        disabled={paying}
        onClick={handlePay}
        className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-full bg-[#0b2e22] hover:bg-[#123d2e] text-[#5fd194] font-semibold px-6 py-2.5 text-[13.5px] transition-colors cursor-pointer disabled:opacity-60"
      >
        {paying ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <CreditCard className="w-4 h-4" />
        )}
        <span>
          {paying
            ? "Opening Razorpay..."
            : `Pay ${formatCurrency(amountInr)} with Razorpay${
                config.isTestMode ? " (Test)" : ""
              }`}
        </span>
      </button>
    </div>
  );
}
