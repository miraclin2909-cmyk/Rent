import type { BookingStatus, PaymentStatus, ShipmentStatus, RentalLifecycleStatus } from "@prisma/client";

export function formatCurrency(value: number | string | null | undefined, currency = "INR"): string {
  if (value === null || value === undefined || value === "") return "Price on Quote";
  const num = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(num)) return "Price on Quote";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function generateRequestCode(bookingType: "BUY" | "RENT"): string {
  const prefix = bookingType === "BUY" ? "PUR" : "RNT";
  const year = new Date().getFullYear();
  const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
  const stamp = Date.now().toString(36).slice(-3).toUpperCase();
  return `${prefix}-${year}-${stamp}${rand}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[<>]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "item";
}

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_ADMIN_VERIFICATION: {
    label: "Pending Admin Verification",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  APPROVED_PAYMENT_PENDING: {
    label: "Approved - Payment Pending",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  REJECTED: {
    label: "Rejected",
    badgeClass: "bg-red-50 text-red-800 border-red-200",
  },
  PAYMENT_SUBMITTED: {
    label: "Payment Submitted",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  PAYMENT_UNDER_VERIFICATION: {
    label: "Under Verification",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  CONFIRMED: {
    label: "Confirmed",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  PROCESSING: {
    label: "Processing",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  SHIPPED: {
    label: "Shipped / Dispatched",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  DELIVERED: {
    label: "Delivered",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  RENTAL_ACTIVE: {
    label: "Rental Active",
    badgeClass: "bg-indigo-50 text-indigo-800 border-indigo-200",
  },
  RETURNED: {
    label: "Returned",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  COMPLETED: {
    label: "Completed",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  CANCELLED: {
    label: "Cancelled",
    badgeClass: "bg-neutral-100 text-neutral-600 border-neutral-200",
  },
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  { label: string; badgeClass: string }
> = {
  NOT_INITIATED: {
    label: "Not Initiated",
    badgeClass: "bg-neutral-100 text-neutral-600 border-neutral-200",
  },
  AWAITING_PAYMENT: {
    label: "Awaiting Payment",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  PAYMENT_SUBMITTED: {
    label: "Payment Submitted",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  },
  UNDER_VERIFICATION: {
    label: "Under Verification",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  },
  PAYMENT_VERIFIED: {
    label: "Payment Verified",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  PAYMENT_REJECTED: {
    label: "Payment Rejected",
    badgeClass: "bg-red-50 text-red-800 border-red-200",
  },
  REFUNDED: {
    label: "Refunded",
    badgeClass: "bg-neutral-100 text-neutral-700 border-neutral-200",
  },
};

export const SHIPMENT_STATUS_LABELS: Record<ShipmentStatus, string> = {
  ORDER_PROCESSING: "Order Processing",
  PACKING: "Packing",
  READY_FOR_DISPATCH: "Ready for Dispatch",
  SHIPPED: "Shipped",
  OUT_FOR_DELIVERY: "Out for Delivery",
  DELIVERED: "Delivered",
  SCHEDULED_INSTALLATION: "Scheduled for Installation",
  INSTALLATION_COMPLETED: "Installation Completed",
  RENTAL_ACTIVE: "Rental Active",
  DISMANTLING_SCHEDULED: "Dismantling Scheduled",
  RETURNED: "Returned",
  INSPECTION_COMPLETED: "Inspection Completed",
  BOOKING_CLOSED: "Booking Closed",
};

export const RENTAL_LIFECYCLE_LABELS: Record<RentalLifecycleStatus, string> = {
  PENDING: "Pending",
  SCHEDULED_INSTALLATION: "Scheduled for Installation",
  INSTALLATION_COMPLETED: "Installation Completed",
  RENTAL_ACTIVE: "Rental Active",
  DISMANTLING_SCHEDULED: "Dismantling Scheduled",
  RETURNED: "Returned",
  INSPECTION_COMPLETED: "Inspection Completed",
  CLOSED: "Booking Closed",
};

export const BUY_SHIPMENT_STAGES: ShipmentStatus[] = [
  "ORDER_PROCESSING",
  "PACKING",
  "READY_FOR_DISPATCH",
  "SHIPPED",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export const RENT_SHIPMENT_STAGES: ShipmentStatus[] = [
  "ORDER_PROCESSING",
  "PACKING",
  "READY_FOR_DISPATCH",
  "SHIPPED",
  "SCHEDULED_INSTALLATION",
  "INSTALLATION_COMPLETED",
  "RENTAL_ACTIVE",
  "DISMANTLING_SCHEDULED",
  "RETURNED",
  "INSPECTION_COMPLETED",
  "BOOKING_CLOSED",
];
