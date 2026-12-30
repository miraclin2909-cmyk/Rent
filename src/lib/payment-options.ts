export const RENTAL_ADVANCE_PERCENT = 30;

export type PaymentPlan = "FULL" | "ADVANCE" | "BALANCE";
export type OnlinePaymentMethod =
  | "UPI"
  | "BANK_NEFT_RTGS"
  | "CARD_GATEWAY"
  | "MANUAL_TRANSFER";

export const ONLINE_PAYMENT_METHODS: Array<{
  value: OnlinePaymentMethod;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    value: "UPI",
    label: "UPI (GPay / PhonePe / Paytm / BHIM)",
    shortLabel: "UPI",
    description: "Instant transfer via UPI ID or QR code.",
  },
  {
    value: "BANK_NEFT_RTGS",
    label: "Net Banking (NEFT / RTGS / IMPS)",
    shortLabel: "Net Banking",
    description: "Direct online bank transfer from any bank account.",
  },
  {
    value: "CARD_GATEWAY",
    label: "Debit / Credit Card",
    shortLabel: "Card",
    description: "Pay online with Visa, Mastercard, or RuPay card.",
  },
  {
    value: "MANUAL_TRANSFER",
    label: "Manual Bank / Cheque Transfer",
    shortLabel: "Bank Transfer",
    description: "Offline transfer with reference ID & proof upload.",
  },
];

export function calculateRentalAdvance(totalPayable: number): {
  advanceAmount: number;
  balanceAmount: number;
  advancePercent: number;
} {
  const safeTotal = Math.max(0, Math.round(Number(totalPayable) || 0));
  const advanceAmount = Math.round((safeTotal * RENTAL_ADVANCE_PERCENT) / 100);
  return {
    advanceAmount,
    balanceAmount: Math.max(0, safeTotal - advanceAmount),
    advancePercent: RENTAL_ADVANCE_PERCENT,
  };
}

function formatInr(amount: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);
}

export function buildApprovalNotificationCopy(input: {
  requestCode: string;
  bookingType: "BUY" | "RENT";
  totalPayable: number;
  note?: string;
}): { title: string; message: string } {
  const totalStr = formatInr(input.totalPayable);
  const noteSuffix = input.note ? ` Note: ${input.note}` : "";

  if (input.bookingType === "RENT") {
    return {
      title: `Admin Decision: Accepted — Full Payment Required (${input.requestCode})`,
      message: `Your rental request ${input.requestCode} has been accepted. Total payable: ${totalStr} (Full Payment 100% as a single payment). Supported online methods: UPI, Net Banking (NEFT/RTGS), Debit/Credit Card, or Manual Bank Transfer.${noteSuffix}`,
    };
  }

  return {
    title: `Admin Decision: Accepted — Full Payment Required (${input.requestCode})`,
    message: `Your purchase request ${input.requestCode} has been accepted. Total payable: ${totalStr} (Full Payment 100% as a single payment). Choose an online payment method to proceed: UPI, Net Banking (NEFT/RTGS), Debit/Credit Card, or Manual Bank Transfer.${noteSuffix}`,
  };
}

export function buildRejectionNotificationCopy(input: {
  requestCode: string;
  bookingType: "BUY" | "RENT";
  reason?: string;
}): { title: string; message: string } {
  const kind = input.bookingType === "RENT" ? "rental" : "purchase";
  const reasonText = input.reason?.trim() || "Rejected by administrator.";
  return {
    title: `Admin Decision: Rejected (${input.requestCode})`,
    message: `Your ${kind} request ${input.requestCode} was rejected by the administrator. Reason: ${reasonText}`,
  };
}

export function calculatePaymentSummary(
  totalPayable: number,
  payments: Array<{ amount: number; status: string }>
): {
  totalPayable: number;
  verifiedPaid: number;
  pendingSubmitted: number;
  remainingBalance: number;
  hasPendingSubmission: boolean;
  hasBalanceDue: boolean;
  isFullyPaid: boolean;
} {
  const safeTotal = Math.max(0, Math.round(Number(totalPayable) || 0));
  const verifiedPaid = Math.round(
    payments
      .filter((p) => p.status === "PAYMENT_VERIFIED")
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );
  const pendingRows = payments.filter(
    (p) => p.status === "PAYMENT_SUBMITTED" || p.status === "UNDER_VERIFICATION"
  );
  const pendingSubmitted = Math.round(
    pendingRows.reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  );
  const remainingBalance = Math.max(0, safeTotal - verifiedPaid);
  return {
    totalPayable: safeTotal,
    verifiedPaid,
    pendingSubmitted,
    remainingBalance,
    hasPendingSubmission: pendingRows.length > 0,
    hasBalanceDue: verifiedPaid > 0 && remainingBalance > 0,
    isFullyPaid: safeTotal > 0 && remainingBalance === 0,
  };
}

/**
 * Identifies empty AWAITING_PAYMENT placeholder records auto-created when an admin
 * approves a booking before the customer selects a payment method or submits a reference.
 */
export function isPlaceholderAwaitingPayment(p: {
  status: string;
  transactionReference?: string | null;
}): boolean {
  return p.status === "AWAITING_PAYMENT" && !p.transactionReference?.trim();
}

/**
 * Removes superseded empty AWAITING_PAYMENT placeholder rows whenever the same booking
 * already has any submitted, under-verification, verified, rejected, or refunded payment.
 * Preserves real MANUAL_TRANSFER payments submitted with a transaction reference.
 */
export function filterVisiblePayments<
  T extends {
    status: string;
    transactionReference?: string | null;
    bookingRequestId?: string;
    bookingRequest?: object;
  },
>(payments: T[]): T[] {
  const bookingsWithActivity = new Set<string>();
  let singleBookingHasActivity = false;

  const getBookingId = (p: T): string | undefined => {
    const req = p.bookingRequest as { id?: unknown } | undefined;
    if (req && typeof req.id === "string") return req.id;
    return p.bookingRequestId;
  };

  for (const p of payments) {
    if (!isPlaceholderAwaitingPayment(p)) {
      const bookingId = getBookingId(p);
      if (bookingId) bookingsWithActivity.add(bookingId);
      else singleBookingHasActivity = true;
    }
  }

  return payments.filter((p) => {
    if (!isPlaceholderAwaitingPayment(p)) return true;
    const bookingId = getBookingId(p);
    if (bookingId) return !bookingsWithActivity.has(bookingId);
    return !singleBookingHasActivity;
  });
}

/**
 * Formats a payment method for display. Empty AWAITING_PAYMENT placeholders are shown
 * as "Method not selected yet" instead of the misleading default "MANUAL TRANSFER".
 */
export function formatPaymentMethodLabel(p: {
  method: string;
  status: string;
  transactionReference?: string | null;
}): string {
  if (isPlaceholderAwaitingPayment(p)) {
    return "Method not selected yet";
  }
  switch (p.method) {
    case "UPI":
      return "UPI";
    case "BANK_NEFT_RTGS":
      return "Net Banking (NEFT / RTGS)";
    case "CARD_GATEWAY":
      return "Debit / Credit Card";
    case "MANUAL_TRANSFER":
      return "Manual Bank / Cheque Transfer";
    default:
      return p.method.replace(/_/g, " ");
  }
}
