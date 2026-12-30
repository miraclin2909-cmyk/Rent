"use client";

import { useCallback, useState } from "react";
import {
  Ban,
  Building2,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  Landmark,
  Loader2,
  Smartphone,
  Truck,
  Upload,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { BookingProgressTracker } from "@/components/BookingProgressTracker";
import { DocumentDownloadButton } from "@/components/DocumentDownloadButton";
import { RazorpayCheckoutButton } from "@/components/RazorpayCheckoutButton";
import {
  BookingStatusBadge,
  BookingTypeBadge,
  PaymentStatusBadge,
} from "@/components/StatusBadge";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  RENTAL_LIFECYCLE_LABELS,
  SHIPMENT_STATUS_LABELS,
} from "@/lib/format";
import {
  ONLINE_PAYMENT_METHODS,
  calculatePaymentSummary,
  filterVisiblePayments,
  formatPaymentMethodLabel,
  type OnlinePaymentMethod,
  type PaymentPlan,
} from "@/lib/payment-options";
import type { SerializedBookingDetail } from "@/lib/booking-detail";

function renderMethodIcon(method: OnlinePaymentMethod) {
  switch (method) {
    case "UPI":
      return <Smartphone className="w-4 h-4" />;
    case "BANK_NEFT_RTGS":
      return <Building2 className="w-4 h-4" />;
    case "CARD_GATEWAY":
      return <CreditCard className="w-4 h-4" />;
    default:
      return <Landmark className="w-4 h-4" />;
  }
}

export function BookingDetailClient({
  initialBooking,
  initialPlan = "FULL",
  initialMethod = "UPI",
  initialPaymentSubmitted = false,
  initialPaymentError = "",
}: {
  initialBooking: SerializedBookingDetail;
  initialPlan?: PaymentPlan;
  initialMethod?: OnlinePaymentMethod;
  initialPaymentSubmitted?: boolean;
  initialPaymentError?: string;
}) {
  const [booking, setBooking] = useState<SerializedBookingDetail>(initialBooking);
  const [submittingPay, setSubmittingPay] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(
    initialPaymentSubmitted
      ? "Your payment details have been submitted and queued for administrator verification."
      : null
  );
  const [bannerError, setBannerError] = useState<string | null>(
    initialPaymentError || null
  );

  const [payForm, setPayForm] = useState<{
    paymentPlan: PaymentPlan;
    method: OnlinePaymentMethod;
    transactionReference: string;
    remarks: string;
    proofUrl: string;
    proofName: string;
    proofMime: string;
  }>({
    paymentPlan: initialPlan,
    method: initialMethod,
    transactionReference: "",
    remarks: "",
    proofUrl: "",
    proofName: "",
    proofMime: "",
  });

  const refreshBooking = useCallback(async () => {
    const res = await fetch(`/api/bookings/${booking.id}`, {
      cache: "no-store",
      credentials: "include",
    });
    if (res.ok) {
      const data = await res.json();
      setBooking(data.booking);
    }
  }, [booking.id]);

  async function handleProofUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload", {
        method: "POST",
        credentials: "include",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Upload failed");
        return;
      }
      setPayForm((p) => ({
        ...p,
        proofUrl: data.url,
        proofName: data.fileName,
        proofMime: data.mimeType,
      }));
      toast.success("Payment proof uploaded.");
    } finally {
      setUploading(false);
    }
  }

  async function handlePaymentSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      paymentPlan: String(fd.get("paymentPlan") || payForm.paymentPlan || "FULL"),
      method: String(fd.get("method") || payForm.method || "UPI"),
      transactionReference: String(
        fd.get("transactionReference") || payForm.transactionReference || ""
      ),
      remarks: String(fd.get("remarks") || payForm.remarks || ""),
      proofUrl: String(fd.get("proofUrl") || payForm.proofUrl || ""),
      proofName: String(fd.get("proofName") || payForm.proofName || ""),
      proofMime: String(fd.get("proofMime") || payForm.proofMime || ""),
    };

    setBannerError(null);
    setBannerSuccess(null);
    setSubmittingPay(true);
    try {
      const res = await fetch(`/api/bookings/${booking.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data.error || "Failed to submit payment.");
        toast.error(data.error || "Failed to submit payment.");
        return;
      }
      setBannerSuccess(
        "Your payment details have been submitted and queued for administrator verification."
      );
      toast.success("Payment submitted for administrator verification.");
      setPayForm((prev) => ({
        ...prev,
        transactionReference: "",
        remarks: "",
        proofUrl: "",
        proofName: "",
        proofMime: "",
      }));
      await refreshBooking();
    } finally {
      setSubmittingPay(false);
    }
  }

  async function handleCancelConfirm() {
    setCancelling(true);
    try {
      const res = await fetch(`/api/bookings/${booking.id}/cancel`, {
        method: "POST",
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not cancel request.");
        return;
      }
      toast.success("Booking request cancelled.");
      setConfirmingCancel(false);
      await refreshBooking();
    } finally {
      setCancelling(false);
    }
  }

  const totalPayable = booking.quotation ? Number(booking.quotation.totalPayable) : 0;
  const paymentSummary = calculatePaymentSummary(
    totalPayable,
    booking.payments.map((p) => ({ amount: Number(p.amount), status: p.status }))
  );
  const latestNonAwaitingPayment = booking.payments.find(
    (p) => p.status !== "AWAITING_PAYMENT"
  );
  const latestRejectedPayment =
    latestNonAwaitingPayment?.status === "PAYMENT_REJECTED"
      ? latestNonAwaitingPayment
      : null;

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="corner-card rounded-md p-6 bg-white flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="font-mono text-[14px] font-semibold text-[#0b2e22]">
              {booking.requestCode}
            </span>
            <BookingTypeBadge type={booking.bookingType} />
            <BookingStatusBadge status={booking.status} />
            <PaymentStatusBadge
              status={
                latestRejectedPayment && paymentSummary.verifiedPaid === 0
                  ? "PAYMENT_REJECTED"
                  : booking.paymentStatus
              }
            />
            {latestRejectedPayment && paymentSummary.verifiedPaid > 0 && (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap bg-red-50 text-red-800 border-red-200">
                Balance Payment Rejected
              </span>
            )}
          </div>
          <h1 className="text-[24px] font-semibold text-[#0b2e22]">
            {booking.items[0]?.product.name ?? "<PRODUCT_NAME>"}
            {booking.items.length > 1 ? ` (+${booking.items.length - 1} more)` : ""}
          </h1>
          <p className="text-[13px] text-[#4c695b] mt-0.5">
            Submitted {formatDateTime(booking.createdAt)} · Total Qty{" "}
            {booking.items.reduce((s, i) => s + i.quantity, 0)} ({booking.items.length} line
            {booking.items.length === 1 ? "" : "s"})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {paymentSummary.verifiedPaid > 0 && (
            <>
              <a
                href={`/my-bookings/${booking.id}/bill`}
                className="btn-secondary !py-2 !px-3.5 !text-[12.5px] no-underline"
              >
                <Eye className="w-4 h-4" />
                Preview Bill
              </a>
              <DocumentDownloadButton
                pdfUrl={`/api/bookings/${encodeURIComponent(booking.id)}/bill?download=1`}
                fallbackHref={`/api/bookings/${encodeURIComponent(booking.id)}/bill?format=html`}
                filename={`INV-${booking.requestCode}.pdf`}
                label={
                  paymentSummary.isFullyPaid
                    ? "Download Bill (PDF)"
                    : "Download Advance Bill (PDF)"
                }
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-[12.5px] font-semibold no-underline transition-colors"
              />
            </>
          )}
          {["PENDING_ADMIN_VERIFICATION", "APPROVED_PAYMENT_PENDING"].includes(
            booking.status
          ) &&
            (confirmingCancel ? (
              <div className="flex items-center gap-2">
                <span className="text-[12px] text-red-800 font-medium">Cancel request?</span>
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleCancelConfirm}
                  className="px-3 py-1.5 rounded bg-red-600 text-white text-[12px] font-semibold hover:bg-red-700 cursor-pointer"
                >
                  {cancelling ? "Cancelling..." : "Confirm Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingCancel(false)}
                  className="btn-secondary !py-1.5 !px-3 !text-[12px]"
                >
                  Keep
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingCancel(true)}
                className="btn-secondary !text-red-700 !border-red-200 hover:!bg-red-50"
              >
                <Ban className="w-4 h-4" />
                Cancel Request
              </button>
            ))}
        </div>
      </div>

      {/* Booked Products Preview */}
      <div className="corner-card rounded-md p-6 bg-white space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[#0b2e22]">
            Booked Products Preview ({booking.items.length})
          </h2>
        </div>
        <div className="divide-y divide-black/[0.06]">
          {booking.items.map((item) => {
            const img = item.product.images[0]?.url || "/images/product-1.jpg";
            return (
              <div
                key={item.id}
                className="py-3.5 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <img
                    src={img}
                    alt={item.product.name}
                    className="w-20 h-16 object-cover rounded border border-black/10 shrink-0 bg-[#dce9e1]"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-[14px] text-[#0b2e22]">
                      {item.product.name}
                    </p>
                    <p className="text-[12px] text-[#4c695b]">
                      <span className="font-mono">{item.product.sku}</span> ·{" "}
                      Qty: <strong>{item.quantity}</strong>
                    </p>
                    <p className="text-[12px] text-[#3d594c] mt-0.5">
                      {item.unitPrice !== null ? `Unit: ${formatCurrency(item.unitPrice)}` : ""}
                      {item.lineTotal !== null
                        ? ` · Line Total: ${formatCurrency(item.lineTotal)}`
                        : ""}
                      {item.securityDeposit !== null && item.securityDeposit > 0
                        ? ` · Deposit: ${formatCurrency(item.securityDeposit)}`
                        : ""}
                    </p>
                  </div>
                </div>
                <a
                  href={`/products/${item.product.slug}`}
                  className="btn-secondary !py-1.5 !px-3.5 !text-[12px] no-underline shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview Product
                </a>
              </div>
            );
          })}
        </div>
      </div>

      {/* Visual Progress Tracker */}
      <div className="corner-card rounded-md p-6 bg-white">
        <h2 className="text-[14px] uppercase tracking-[0.1em] text-[#136c45] font-semibold mb-5">
          Order &amp; Fulfilment Progress
        </h2>
        <BookingProgressTracker
          bookingType={booking.bookingType}
          status={booking.status}
          paymentStatus={
            latestRejectedPayment && paymentSummary.verifiedPaid === 0
              ? "PAYMENT_REJECTED"
              : booking.paymentStatus
          }
        />
      </div>

      {booking.rejectionReason && (
        <div className="p-5 rounded-md border border-red-200 bg-red-50 text-red-900">
          <p className="font-semibold text-[14px]">Rejection Reason</p>
          <p className="text-[14px] mt-1">{booking.rejectionReason}</p>
        </div>
      )}

      {latestRejectedPayment && (
        <div
          role="alert"
          className="p-5 rounded-md border border-red-300 bg-red-50 text-red-950 flex flex-wrap items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <XCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[14.5px] text-red-900">
                {paymentSummary.verifiedPaid > 0
                  ? "Remaining Balance Payment Rejected"
                  : "Payment Rejected by Administrator"}
              </p>
              <p className="text-[13px] text-red-800 mt-0.5">
                Payment of{" "}
                <strong>{formatCurrency(latestRejectedPayment.amount)}</strong> (Ref:{" "}
                <span className="font-mono">
                  {latestRejectedPayment.transactionReference || "—"}
                </span>
                ) could not be verified.
                {latestRejectedPayment.remarks
                  ? ` Reason: ${latestRejectedPayment.remarks}`
                  : ""}
              </p>
              <p className="text-[12.5px] text-red-800/90 mt-1">
                {paymentSummary.verifiedPaid > 0
                  ? "Your previously verified advance remains intact. Please resubmit your remaining balance payment details below."
                  : "Your booking is NOT confirmed yet. Please submit valid payment details below."}
              </p>
            </div>
          </div>
          <a
            href={
              paymentSummary.verifiedPaid > 0 ? "#balance-payment" : "#payment-options"
            }
            className="inline-flex items-center gap-1.5 rounded-full bg-red-700 hover:bg-red-800 text-white px-4 py-2 text-[12px] font-semibold no-underline shrink-0"
          >
            Resubmit Payment
          </a>
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="p-4 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900 flex items-center gap-2.5 text-[13px] font-medium"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{bannerSuccess}</span>
        </div>
      )}

      {bannerError && (
        <div
          role="alert"
          className="p-4 rounded-md border border-red-200 bg-red-50 text-red-900 text-[13px] font-medium"
        >
          {bannerError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Quotation & Payment Submission */}
        <div className="lg:col-span-7 space-y-6">
          {booking.quotation && (() => {
            const isQuotationIssuedByAdmin = ![
              "PENDING_ADMIN_VERIFICATION",
              "REJECTED",
              "CANCELLED",
            ].includes(booking.status);
            return (
            <div
              id="payment-options"
              className="corner-card rounded-md p-6 bg-white space-y-5 scroll-mt-24"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-[#136c45]" />
                  <h2 className="text-[17px] font-semibold">
                    {isQuotationIssuedByAdmin
                      ? "Approved Quotation & Payment Options"
                      : "Quotation Requested — Pending Admin Approval"}
                  </h2>
                </div>
                {isQuotationIssuedByAdmin && (
                  <div className="flex items-center gap-2">
                    <a
                      href={`/quotation?bookingId=${encodeURIComponent(booking.id)}`}
                      className="btn-secondary !py-1.5 !px-3 !text-[12px] no-underline"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Preview Quote
                    </a>
                    <DocumentDownloadButton
                      pdfUrl={`/api/quotation/preview?bookingId=${encodeURIComponent(booking.id)}&download=1`}
                      fallbackHref={`/api/quotation/preview?bookingId=${encodeURIComponent(booking.id)}&format=html`}
                      filename={`QUO-${booking.requestCode}.pdf`}
                      label="Quote PDF"
                      iconSize="w-3.5 h-3.5"
                      className="btn-secondary !py-1.5 !px-3 !text-[12px] no-underline"
                    />
                  </div>
                )}
              </div>

              {!isQuotationIssuedByAdmin && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12.5px] text-amber-900">
                  Your quotation request is waiting for administrator review. Preview and download
                  options will appear here once the admin sends your quotation.
                </div>
              )}

              <dl className="divide-y divide-black/[0.06] text-[14px]">
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Subtotal</dt>
                  <dd className="font-medium">{formatCurrency(booking.quotation.subtotal)}</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Tax / Applicable Charges</dt>
                  <dd className="font-medium">{formatCurrency(booking.quotation.taxAmount)}</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Delivery Charge</dt>
                  <dd className="font-medium">
                    {formatCurrency(booking.quotation.deliveryCharge)}
                  </dd>
                </div>
                {booking.quotation.securityDeposit > 0 && (
                  <div className="py-2 flex justify-between">
                    <dt className="text-[#3d594c]">Security Deposit (Refundable)</dt>
                    <dd className="font-medium">
                      {formatCurrency(booking.quotation.securityDeposit)}
                    </dd>
                  </div>
                )}
                {booking.quotation.discountAmount > 0 && (
                  <div className="py-2 flex justify-between text-emerald-700">
                    <dt>Discount</dt>
                    <dd>-{formatCurrency(booking.quotation.discountAmount)}</dd>
                  </div>
                )}
                <div className="py-3 flex justify-between text-[16px] font-semibold text-[#0b2e22]">
                  <dt>Total Payable</dt>
                  <dd>{formatCurrency(booking.quotation.totalPayable)}</dd>
                </div>
                {paymentSummary.verifiedPaid > 0 && (
                  <>
                    <div className="py-2 flex justify-between text-emerald-700">
                      <dt>Paid (Verified)</dt>
                      <dd className="font-semibold">
                        {formatCurrency(paymentSummary.verifiedPaid)}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between text-[15px] font-bold">
                      <dt
                        className={
                          paymentSummary.remainingBalance > 0
                            ? "text-amber-800"
                            : "text-emerald-700"
                        }
                      >
                        {paymentSummary.remainingBalance > 0
                          ? "Remaining Balance Due"
                          : "Payment Status"}
                      </dt>
                      <dd
                        className={
                          paymentSummary.remainingBalance > 0
                            ? "text-amber-800"
                            : "text-emerald-700"
                        }
                      >
                        {paymentSummary.remainingBalance > 0
                          ? formatCurrency(paymentSummary.remainingBalance)
                          : "Paid in Full"}
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              <div className="p-4 rounded-md bg-[#f2f7f4] border border-black/10 text-[13px] space-y-1.5">
                <p className="font-semibold text-[#0b2e22]">Payment Instructions</p>
                <p className="text-[#2b4b3d] leading-relaxed">
                  {booking.quotation.paymentInstructions}
                </p>
                <p className="text-[12px] text-[#5b7669] pt-1">
                  Payment Deadline:{" "}
                  <strong>{formatDate(booking.quotation.paymentDeadline)}</strong>
                </p>
              </div>

              {paymentSummary.hasPendingSubmission &&
                booking.status !== "APPROVED_PAYMENT_PENDING" && (
                  <div className="p-4 rounded-md border border-amber-200 bg-amber-50 text-amber-900 text-[13px] font-medium">
                    Your remaining balance payment (
                    {formatCurrency(paymentSummary.pendingSubmitted)}) has been submitted and is
                    awaiting administrator verification.
                  </div>
                )}

              {paymentSummary.isFullyPaid && (
                <div className="p-3.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900 text-[13px] font-semibold flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Paid in full ({formatCurrency(paymentSummary.verifiedPaid)} verified).
                    </span>
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/my-bookings/${booking.id}/bill`}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-900 px-3.5 py-1.5 text-[12px] font-semibold no-underline transition-colors"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview Bill
                    </a>
                    <DocumentDownloadButton
                      pdfUrl={`/api/bookings/${encodeURIComponent(booking.id)}/bill?download=1`}
                      fallbackHref={`/api/bookings/${encodeURIComponent(booking.id)}/bill?format=html`}
                      filename={`INV-${booking.requestCode}.pdf`}
                      label="Download Bill (PDF)"
                      iconSize="w-3.5 h-3.5"
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-1.5 text-[12px] font-semibold no-underline transition-colors"
                    />
                  </div>
                </div>
              )}

              {/* Remaining Balance Payment Form (after Advance Payment is verified) */}
              {paymentSummary.hasBalanceDue &&
                !paymentSummary.hasPendingSubmission &&
                booking.status !== "APPROVED_PAYMENT_PENDING" &&
                !["REJECTED", "CANCELLED"].includes(booking.status) && (
                  <form
                    id="balance-payment"
                    method="POST"
                    action={`/api/bookings/${booking.id}/payments`}
                    onSubmit={handlePaymentSubmit}
                    className="payment-options-form pt-4 border-t border-black/10 space-y-4 scroll-mt-24"
                  >
                    <input type="hidden" name="paymentPlan" value="BALANCE" />
                    <input type="hidden" name="proofUrl" value={payForm.proofUrl} />
                    <input type="hidden" name="proofName" value={payForm.proofName} />
                    <input type="hidden" name="proofMime" value={payForm.proofMime} />
                    <input
                      type="hidden"
                      name="returnTo"
                      value={`/my-bookings/${booking.id}#balance-payment`}
                    />

                    <div>
                      <h3 className="text-[15px] font-semibold text-[#0b2e22]">
                        Pay Remaining Balance ({formatCurrency(paymentSummary.remainingBalance)})
                      </h3>
                      <p className="text-[12px] text-[#4c695b] mt-0.5">
                        Your advance of {formatCurrency(paymentSummary.verifiedPaid)} is verified.
                        Pay instantly with Razorpay or submit a manual reference ID below.
                      </p>
                    </div>

                    <RazorpayCheckoutButton
                      bookingId={booking.id}
                      requestCode={booking.requestCode}
                      paymentPlan="BALANCE"
                      amountInr={paymentSummary.remainingBalance}
                      planLabel="Remaining Balance Payment"
                      onSuccess={async (msg) => {
                        setBannerError(null);
                        setBannerSuccess(msg);
                        await refreshBooking();
                      }}
                      onError={(msg) => setBannerError(msg)}
                    />

                    <div className="relative flex items-center py-1">
                      <div className="flex-grow border-t border-black/10" />
                      <span className="shrink-0 mx-3 text-[11px] uppercase tracking-wider text-[#5b7669] font-medium">
                        Or submit manual payment reference
                      </span>
                      <div className="flex-grow border-t border-black/10" />
                    </div>

                    <fieldset className="space-y-2 border-0 p-0 m-0">
                      <legend className="text-[13px] font-semibold text-[#0b2e22] mb-2">
                        Select Online Payment Method *
                      </legend>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {ONLINE_PAYMENT_METHODS.map((opt) => (
                          <label
                            key={opt.value}
                            className="block text-left rounded-md border p-3 transition-colors cursor-pointer bg-white border-black/15 hover:border-black/40 has-[:checked]:border-[#0b2e22] has-[:checked]:bg-[#5fd194]/15 has-[:checked]:ring-1 has-[:checked]:ring-[#0b2e22]"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#0b2e22]">
                                {renderMethodIcon(opt.value)}
                                <span>{opt.shortLabel}</span>
                              </span>
                              <input
                                type="radio"
                                name="method"
                                value={opt.value}
                                checked={payForm.method === opt.value}
                                onChange={() =>
                                  setPayForm((p) => ({ ...p, method: opt.value }))
                                }
                                className="h-4 w-4 accent-[#0b2e22] cursor-pointer shrink-0"
                              />
                            </div>
                            <p className="text-[11.5px] text-[#3d594c] mt-1">
                              {opt.description}
                            </p>
                          </label>
                        ))}
                      </div>
                    </fieldset>

                    <div className="rounded-md bg-[#0b2e22] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-[11px] uppercase tracking-wider text-white/70">
                          Remaining Balance Due
                        </p>
                        <p className="text-[12px] text-white/85">
                          Balance Settlement ·{" "}
                          {ONLINE_PAYMENT_METHODS.map((m) => (
                            <span key={m.value} data-method-label={m.value}>
                              {m.shortLabel}
                            </span>
                          ))}
                        </p>
                      </div>
                      <p className="text-[20px] font-bold text-[#5fd194]">
                        {formatCurrency(paymentSummary.remainingBalance)}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[12px] font-medium mb-1">
                          Transaction / UTR Reference ID *
                        </label>
                        <input
                          type="text"
                          name="transactionReference"
                          required
                          value={payForm.transactionReference}
                          onChange={(e) =>
                            setPayForm({ ...payForm, transactionReference: e.target.value })
                          }
                          className="input-field"
                          placeholder="Enter transaction reference ID"
                        />
                      </div>
                      <div>
                        <label className="block text-[12px] font-medium mb-1">
                          Upload Payment Proof (optional)
                        </label>
                        <label className="w-full inline-flex items-center gap-2 btn-secondary !py-2 cursor-pointer truncate">
                          {uploading ? (
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          ) : (
                            <Upload className="w-4 h-4 shrink-0" />
                          )}
                          <span className="truncate">
                            {payForm.proofName || "Choose proof file"}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,application/pdf"
                            className="hidden"
                            onChange={handleProofUpload}
                          />
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[12px] font-medium mb-1">Remarks</label>
                      <textarea
                        name="remarks"
                        rows={2}
                        value={payForm.remarks}
                        onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })}
                        className="input-field"
                        placeholder="Optional note for remaining balance payment"
                      />
                    </div>

                    <button type="submit" disabled={submittingPay} className="btn-primary">
                      {submittingPay && <Loader2 className="w-4 h-4 animate-spin" />}
                      Pay Remaining Balance ({formatCurrency(paymentSummary.remainingBalance)})
                    </button>
                  </form>
                )}

              {booking.status === "APPROVED_PAYMENT_PENDING" && (
                <form
                  method="POST"
                  action={`/api/bookings/${booking.id}/payments`}
                  onSubmit={handlePaymentSubmit}
                  className="payment-options-form pt-4 border-t border-black/10 space-y-5"
                >
                  <input type="hidden" name="paymentPlan" value="FULL" />
                  <input type="hidden" name="proofUrl" value={payForm.proofUrl} />
                  <input type="hidden" name="proofName" value={payForm.proofName} />
                  <input type="hidden" name="proofMime" value={payForm.proofMime} />
                  <input
                    type="hidden"
                    name="returnTo"
                    value={`/my-bookings/${booking.id}#payment-options`}
                  />

                  <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0b2e22]">
                      <CreditCard className="w-4 h-4 text-[#136c45] shrink-0" />
                      <span>Full Payment (100%) — Single Payment</span>
                    </div>
                    <span className="text-[16px] font-bold text-[#0e7a4d]">
                      {formatCurrency(totalPayable)}
                    </span>
                  </div>

                  <RazorpayCheckoutButton
                    bookingId={booking.id}
                    requestCode={booking.requestCode}
                    paymentPlan="FULL"
                    amountInr={totalPayable}
                    planLabel={
                      booking.bookingType === "RENT"
                        ? "Rental Full Payment (100%)"
                        : "Purchase Full Payment (100%)"
                    }
                    onSuccess={async (msg) => {
                      setBannerError(null);
                      setBannerSuccess(msg);
                      await refreshBooking();
                    }}
                    onError={(msg) => setBannerError(msg)}
                  />

                  <div className="relative flex items-center py-1">
                    <div className="flex-grow border-t border-black/10" />
                    <span className="shrink-0 mx-3 text-[11px] uppercase tracking-wider text-[#5b7669] font-medium">
                      Or submit manual payment reference
                    </span>
                    <div className="flex-grow border-t border-black/10" />
                  </div>

                  <fieldset className="space-y-2.5 border-0 p-0 m-0">
                    <legend className="text-[13px] font-semibold text-[#0b2e22] mb-2">
                      Select Online Payment Method *
                    </legend>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {ONLINE_PAYMENT_METHODS.map((opt) => (
                        <label
                          key={opt.value}
                          className="block text-left rounded-md border p-3 transition-colors cursor-pointer bg-white border-black/15 hover:border-black/40 has-[:checked]:border-[#0b2e22] has-[:checked]:bg-[#5fd194]/15 has-[:checked]:ring-1 has-[:checked]:ring-[#0b2e22]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#0b2e22]">
                              {renderMethodIcon(opt.value)}
                              <span>{opt.shortLabel}</span>
                            </span>
                            <input
                              type="radio"
                              name="method"
                              value={opt.value}
                              checked={payForm.method === opt.value}
                              onChange={() =>
                                setPayForm((p) => ({ ...p, method: opt.value }))
                              }
                              className="h-4 w-4 accent-[#0b2e22] cursor-pointer shrink-0"
                            />
                          </div>
                          <p className="text-[11.5px] text-[#3d594c] mt-1">{opt.description}</p>
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div className="rounded-md bg-[#0b2e22] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-white/70">
                        Amount Due Now
                      </p>
                      <p className="text-[12px] text-white/85">
                        <span>Full Payment (100%)</span>
                        {" · "}
                        {ONLINE_PAYMENT_METHODS.map((m) => (
                          <span key={m.value} data-method-label={m.value}>
                            {m.shortLabel}
                          </span>
                        ))}
                      </p>
                    </div>
                    <p className="text-[20px] font-bold text-[#5fd194]">
                      <span>{formatCurrency(totalPayable)}</span>
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[12px] font-medium mb-1">
                        Transaction / UTR Reference ID *
                      </label>
                      <input
                        type="text"
                        name="transactionReference"
                        required
                        value={payForm.transactionReference}
                        onChange={(e) =>
                          setPayForm({ ...payForm, transactionReference: e.target.value })
                        }
                        className="input-field"
                        placeholder="Enter transaction reference ID"
                      />
                    </div>
                    <div>
                      <label className="block text-[12px] font-medium mb-1">
                        Upload Payment Proof (JPG, PNG, WEBP, PDF)
                      </label>
                      <label className="w-full inline-flex items-center gap-2 btn-secondary !py-2 cursor-pointer truncate">
                        {uploading ? (
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                        ) : (
                          <Upload className="w-4 h-4 shrink-0" />
                        )}
                        <span className="truncate">
                          {payForm.proofName || "Choose proof file"}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          className="hidden"
                          onChange={handleProofUpload}
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[12px] font-medium mb-1">Remarks</label>
                    <textarea
                      name="remarks"
                      rows={2}
                      value={payForm.remarks}
                      onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })}
                      className="input-field"
                      placeholder="Optional payment note or bank branch reference"
                    />
                  </div>

                  <button type="submit" disabled={submittingPay} className="btn-primary">
                    {submittingPay && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Submit Payment ({formatCurrency(totalPayable)})</span>
                  </button>
                </form>
              )}
            </div>
            );
          })()}

          {booking.shipment && (
            <div className="corner-card rounded-md p-6 bg-white space-y-3">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#136c45]" />
                <h2 className="text-[17px] font-semibold">Shipment &amp; Fulfilment Status</h2>
              </div>
              <p className="text-[15px] font-semibold text-[#0b2e22]">
                {SHIPMENT_STATUS_LABELS[booking.shipment.status] ?? booking.shipment.status}
              </p>
              <dl className="grid grid-cols-2 gap-3 text-[13px] pt-2">
                <div>
                  <dt className="text-[#5b7669]">Shipping Partner</dt>
                  <dd className="font-medium">{booking.shipment.shippingPartner || "—"}</dd>
                </div>
                <div>
                  <dt className="text-[#5b7669]">Tracking Number</dt>
                  <dd className="font-mono font-medium">
                    {booking.shipment.trackingNumber || "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#5b7669]">Dispatch Date</dt>
                  <dd className="font-medium">{formatDate(booking.shipment.dispatchDate)}</dd>
                </div>
                <div>
                  <dt className="text-[#5b7669]">Expected Delivery</dt>
                  <dd className="font-medium">
                    {formatDate(booking.shipment.expectedDeliveryDate)}
                  </dd>
                </div>
              </dl>
              {booking.shipment.remarks && (
                <p className="text-[13px] text-[#3d594c] pt-2 border-t border-black/[0.06]">
                  {booking.shipment.remarks}
                </p>
              )}
            </div>
          )}

          {filterVisiblePayments(booking.payments).length > 0 && (
            <div className="corner-card rounded-md p-6 bg-white space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-[16px] font-semibold">Payment Records</h2>
                {paymentSummary.verifiedPaid > 0 && (
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={`/my-bookings/${encodeURIComponent(booking.id)}/bill`}
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#0b2e22] hover:text-[#136c45] no-underline"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview Bill
                    </a>
                    <DocumentDownloadButton
                      pdfUrl={`/api/bookings/${encodeURIComponent(booking.id)}/bill?download=1`}
                      fallbackHref={`/api/bookings/${encodeURIComponent(booking.id)}/bill?format=html`}
                      filename={`INV-${booking.requestCode}.pdf`}
                      label="Download Full Bill (PDF)"
                      iconSize="w-3.5 h-3.5"
                      className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-800 hover:text-emerald-950 no-underline"
                    />
                  </div>
                )}
              </div>
              <div className="divide-y divide-black/[0.06] text-[13px]">
                {filterVisiblePayments(booking.payments).map((p) => (
                  <div
                    key={p.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-medium text-[#0b2e22]">
                        {formatCurrency(p.amount)} · {formatPaymentMethodLabel(p)}
                      </p>
                      <p className="text-[12px] text-[#5b7669]">
                        Ref: {p.transactionReference || "—"} · {formatDateTime(p.createdAt)}
                      </p>
                      {p.remarks && (
                        <p className="text-[12px] text-[#3d594c] mt-0.5">{p.remarks}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {p.status === "PAYMENT_VERIFIED" && (
                        <>
                          <a
                            href={`/my-bookings/${encodeURIComponent(
                              booking.id
                            )}/bill?paymentId=${encodeURIComponent(p.id)}`}
                            className="inline-flex items-center gap-1 rounded-full border border-black/15 bg-white hover:bg-[#e7f0ea] text-[#0b2e22] px-2.5 py-1 text-[11.5px] font-semibold no-underline transition-colors"
                          >
                            <Eye className="w-3 h-3" />
                            Preview
                          </a>
                          <DocumentDownloadButton
                            pdfUrl={`/api/bookings/${encodeURIComponent(
                              booking.id
                            )}/bill?paymentId=${encodeURIComponent(p.id)}&download=1`}
                            fallbackHref={`/api/bookings/${encodeURIComponent(
                              booking.id
                            )}/bill?paymentId=${encodeURIComponent(p.id)}&format=html`}
                            filename={`RCP-${booking.requestCode}.pdf`}
                            label="Receipt"
                            iconSize="w-3 h-3"
                            className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-2.5 py-1 text-[11.5px] font-semibold no-underline transition-colors"
                          />
                        </>
                      )}
                      <PaymentStatusBadge status={p.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column */}
        <div className="lg:col-span-5 space-y-6">
          {booking.rentalDetail && (
            <div className="corner-card rounded-md p-6 bg-white space-y-3 text-[13px]">
              <h2 className="text-[16px] font-semibold text-[#0b2e22]">Rental Details</h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-[#5b7669]">Start Date</p>
                  <p className="font-medium">{formatDate(booking.rentalDetail.startDate)}</p>
                </div>
                <div>
                  <p className="text-[#5b7669]">End Date</p>
                  <p className="font-medium">{formatDate(booking.rentalDetail.endDate)}</p>
                </div>
                <div>
                  <p className="text-[#5b7669]">Duration</p>
                  <p className="font-medium">{booking.rentalDetail.durationDays} day(s)</p>
                </div>
                <div>
                  <p className="text-[#5b7669]">Return Status</p>
                  <p className="font-medium">
                    {RENTAL_LIFECYCLE_LABELS[booking.rentalDetail.rentalStatus]}
                  </p>
                </div>
              </div>
              {booking.eventLocation && (
                <div className="pt-2 border-t border-black/[0.06]">
                  <p className="text-[#5b7669]">Event / Use Location</p>
                  <p className="font-medium">{booking.eventLocation}</p>
                </div>
              )}
            </div>
          )}

          <div className="corner-card rounded-md p-6 bg-white text-[13px] space-y-2">
            <h2 className="text-[16px] font-semibold text-[#0b2e22] mb-2">
              Customer &amp; Delivery Info
            </h2>
            <p>
              <span className="text-[#5b7669]">Name:</span> {booking.customerName}
            </p>
            <p>
              <span className="text-[#5b7669]">Email:</span> {booking.customerEmail}
            </p>
            <p>
              <span className="text-[#5b7669]">Phone:</span> {booking.customerPhone}
            </p>
            <p>
              <span className="text-[#5b7669]">Address:</span> {booking.deliveryAddress},{" "}
              {booking.city}, {booking.state} {booking.postalCode}
            </p>
            {booking.notes && (
              <p className="pt-2 border-t border-black/[0.06] text-[#3d594c]">
                <span className="text-[#5b7669]">Notes:</span> {booking.notes}
              </p>
            )}
          </div>

          <div className="corner-card rounded-md p-6 bg-white">
            <h2 className="text-[16px] font-semibold text-[#0b2e22] mb-3">Status History</h2>
            <ol className="space-y-3 border-l border-black/15 pl-4 text-[13px]">
              {booking.statusHistory.map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute -left-[21px] top-1.5 w-2.5 h-2.5 rounded-full bg-[#5fd194] border border-[#0b2e22]" />
                  <p className="font-medium text-[#0b2e22]">
                    {h.toStatus.replace(/_/g, " ")}
                  </p>
                  {h.note && <p className="text-[#3d594c] text-[12px]">{h.note}</p>}
                  <p className="text-[11px] text-[#6c8779] mt-0.5">
                    {formatDateTime(h.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
