import type { BookingStatus, PaymentStatus } from "@prisma/client";
import { BOOKING_STATUS_META, PAYMENT_STATUS_META } from "@/lib/format";

export function BookingStatusBadge({ status }: { status: BookingStatus }) {
  const meta = BOOKING_STATUS_META[status] ?? {
    label: status,
    badgeClass: "bg-neutral-100 text-neutral-700 border-neutral-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS_META[status] ?? {
    label: status,
    badgeClass: "bg-neutral-100 text-neutral-700 border-neutral-200",
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium border whitespace-nowrap ${meta.badgeClass}`}
    >
      {meta.label}
    </span>
  );
}

export function BookingTypeBadge({ type }: { type: "BUY" | "RENT" }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold tracking-wide uppercase border ${
        type === "BUY"
          ? "bg-[#0b2e22] text-white border-[#0b2e22]"
          : "bg-[#5fd194]/25 text-[#0f4d32] border-[#5fd194]/60"
      }`}
    >
      {type === "BUY" ? "Buy" : "Rent"}
    </span>
  );
}
