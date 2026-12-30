"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { BookingStatus } from "@prisma/client";
import { Check, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { BOOKING_STATUS_META } from "@/lib/format";

const REJECTED_STATUSES = new Set<BookingStatus>(["REJECTED", "CANCELLED"]);
const ACCEPTED_STATUSES = new Set<BookingStatus>([
  "APPROVED_PAYMENT_PENDING",
  "PAYMENT_SUBMITTED",
  "PAYMENT_UNDER_VERIFICATION",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "RENTAL_ACTIVE",
  "RETURNED",
  "COMPLETED",
]);

const LATER_STAGE_STATUSES = new Set<BookingStatus>([
  "PAYMENT_SUBMITTED",
  "PAYMENT_UNDER_VERIFICATION",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "RENTAL_ACTIVE",
  "RETURNED",
  "COMPLETED",
]);

export function InlineStatusSelect({
  bookingId,
  requestCode,
  initialStatus,
  returnTo = "/admin/bookings",
  onStatusChanged,
}: {
  bookingId: string;
  requestCode: string;
  bookingType?: "BUY" | "RENT";
  initialStatus: BookingStatus;
  returnTo?: string;
  onStatusChanged?: (next: BookingStatus) => void;
}) {
  const [status, setStatus] = useState<BookingStatus>(initialStatus);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setStatus(initialStatus);
  }, [initialStatus]);

  const isAccepted = ACCEPTED_STATUSES.has(status);
  const isRejected = REJECTED_STATUSES.has(status);
  const hasDecision = isAccepted || isRejected;
  const currentMeta = BOOKING_STATUS_META[status];

  async function submitDecision(nextStatus: BookingStatus, note?: string) {
    if (saving || nextStatus === status) return;
    if (nextStatus === "APPROVED_PAYMENT_PENDING" && LATER_STAGE_STATUSES.has(status)) {
      return;
    }

    const prevStatus = status;
    setStatus(nextStatus);
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/bookings/${bookingId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ status: nextStatus, note }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        setStatus(prevStatus);
        toast.error("Admin session required. Redirecting to login.");
        window.location.assign("/admin/login");
        return;
      }
      if (!res.ok) {
        setStatus(prevStatus);
        toast.error(data.error || "Failed to update request status.");
        return;
      }
      const label = nextStatus === "APPROVED_PAYMENT_PENDING" ? "Accepted" : "Rejected";
      toast.success(`${requestCode} marked as ${label}. Customer notified.`);
      onStatusChanged?.(nextStatus);
    } catch {
      setStatus(prevStatus);
      toast.error("Network error while updating status.");
    } finally {
      setSaving(false);
    }
  }

  function handleFormSubmit(
    e: FormEvent<HTMLFormElement>,
    nextStatus: BookingStatus,
    note?: string
  ) {
    e.preventDefault();
    void submitDecision(nextStatus, note);
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <div className="inline-flex items-center gap-1.5">
        <div
          role="group"
          aria-label={`Accept or reject ${requestCode}`}
          className="relative inline-grid grid-cols-2 items-center w-[158px] h-8 rounded-full border border-black/15 bg-neutral-100 p-0.5 select-none shadow-inner"
        >
          {/* Sliding active pill indicator */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(50%-2px)] rounded-full transition-all duration-200 ease-out shadow-sm ${
              isAccepted
                ? "translate-x-0 bg-emerald-600 opacity-100"
                : isRejected
                ? "translate-x-full bg-red-600 opacity-100"
                : "translate-x-0 bg-transparent opacity-0"
            }`}
          />

          {/* Accept side (native POST fallback + smooth JS toggle) */}
          <form
            method="POST"
            action={`/api/admin/bookings/${bookingId}/status`}
            onSubmit={(e) => handleFormSubmit(e, "APPROVED_PAYMENT_PENDING")}
            className="relative z-10 m-0 h-full"
          >
            <input type="hidden" name="status" value="APPROVED_PAYMENT_PENDING" />
            <input type="hidden" name="returnTo" value={returnTo} />
            <button
              type="submit"
              disabled={saving}
              aria-pressed={isAccepted}
              data-decision="accept"
              className={`w-full h-full rounded-full flex items-center justify-center gap-1 text-[11.5px] font-semibold transition-colors duration-200 cursor-pointer disabled:opacity-60 ${
                isAccepted
                  ? "text-white"
                  : "text-neutral-600 hover:text-emerald-700"
              }`}
            >
              <Check className="w-3 h-3 stroke-[2.5]" />
              Accept
            </button>
          </form>

          {/* Reject side (native POST fallback + smooth JS toggle) */}
          <form
            method="POST"
            action={`/api/admin/bookings/${bookingId}/status`}
            onSubmit={(e) =>
              handleFormSubmit(e, "REJECTED", "Rejected by administrator.")
            }
            className="relative z-10 m-0 h-full"
          >
            <input type="hidden" name="status" value="REJECTED" />
            <input type="hidden" name="note" value="Rejected by administrator." />
            <input type="hidden" name="returnTo" value={returnTo} />
            <button
              type="submit"
              disabled={saving}
              aria-pressed={isRejected}
              data-decision="reject"
              className={`w-full h-full rounded-full flex items-center justify-center gap-1 text-[11.5px] font-semibold transition-colors duration-200 cursor-pointer disabled:opacity-60 ${
                isRejected
                  ? "text-white"
                  : "text-neutral-600 hover:text-red-700"
              }`}
            >
              <X className="w-3 h-3 stroke-[2.5]" />
              Reject
            </button>
          </form>
        </div>

        {saving && (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0b2e22] shrink-0" />
        )}
      </div>

      {!hasDecision ? (
        <span className="text-[10.5px] font-medium text-amber-700 pl-1.5">
          Pending Review
        </span>
      ) : LATER_STAGE_STATUSES.has(status) && currentMeta ? (
        <span className="text-[10.5px] font-medium text-[#3d594c] pl-1.5">
          {currentMeta.label}
        </span>
      ) : null}
    </div>
  );
}
