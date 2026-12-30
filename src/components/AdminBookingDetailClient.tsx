"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Loader2,
  Truck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  BookingStatusBadge,
  BookingTypeBadge,
  PaymentStatusBadge,
} from "@/components/StatusBadge";
import {
  BUY_SHIPMENT_STAGES,
  RENT_SHIPMENT_STAGES,
  SHIPMENT_STATUS_LABELS,
  formatCurrency,
  formatDate,
  formatDateTime,
} from "@/lib/format";
import {
  calculatePaymentSummary,
  filterVisiblePayments,
  formatPaymentMethodLabel,
} from "@/lib/payment-options";
import { TERMS_AND_CONDITIONS_LINES, TERMS_AND_CONDITIONS_TITLE } from "@/lib/terms";
import type {
  SerializedAvailabilityCheck,
  SerializedBookingDetail,
} from "@/lib/booking-detail";

export function AdminBookingDetailClient({
  initialBooking,
  initialChecks,
  initialNotified = false,
  initialNotifyError = "",
  initialFulfilmentUpdated = false,
  initialFulfilmentError = "",
}: {
  initialBooking: SerializedBookingDetail;
  initialChecks: SerializedAvailabilityCheck[];
  initialNotified?: boolean;
  initialNotifyError?: string;
  initialFulfilmentUpdated?: boolean;
  initialFulfilmentError?: string;
}) {
  const [booking, setBooking] = useState<SerializedBookingDetail>(initialBooking);
  const [checks, setChecks] = useState<SerializedAvailabilityCheck[]>(initialChecks);
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");

  const estSub =
    initialBooking.items.reduce((sum, item) => sum + (item.lineTotal ?? 0), 0) ||
    initialBooking.quotation?.subtotal ||
    0;
  const estDep =
    initialBooking.items.reduce((sum, item) => sum + (item.securityDeposit ?? 0), 0) ||
    initialBooking.quotation?.securityDeposit ||
    0;

  const [quote, setQuote] = useState({
    subtotal: initialBooking.quotation?.subtotal ?? estSub,
    taxAmount: initialBooking.quotation?.taxAmount ?? Math.round(estSub * 0.18),
    deliveryCharge: initialBooking.quotation?.deliveryCharge ?? 1000,
    securityDeposit: initialBooking.quotation?.securityDeposit ?? estDep,
    discountAmount: initialBooking.quotation?.discountAmount ?? 0,
    paymentInstructions:
      initialBooking.quotation?.paymentInstructions ??
      "Transfer the total payable amount via UPI / NEFT / RTGS / Card and submit the transaction reference and proof for verification. Account Placeholder: <BANK_ACCOUNT_DETAILS>.",
    paymentDeadline: initialBooking.quotation?.paymentDeadline
      ? initialBooking.quotation.paymentDeadline.split("T")[0]
      : new Date(Date.now() + 2 * 86400000).toISOString().split("T")[0],
    notes: initialBooking.quotation?.notes ?? "",
  });

  const [shipForm, setShipForm] = useState({
    status: (initialBooking.shipment?.status ?? "ORDER_PROCESSING") as string,
    shippingPartner: initialBooking.shipment?.shippingPartner ?? "",
    trackingNumber: initialBooking.shipment?.trackingNumber ?? "",
    dispatchDate: initialBooking.shipment?.dispatchDate
      ? initialBooking.shipment.dispatchDate.split("T")[0]
      : "",
    expectedDeliveryDate: initialBooking.shipment?.expectedDeliveryDate
      ? initialBooking.shipment.expectedDeliveryDate.split("T")[0]
      : "",
    remarks: initialBooking.shipment?.remarks ?? "",
    inspectionNotes: "",
  });

  const reload = useCallback(async () => {
    const res = await fetch(`/api/admin/bookings/${booking.id}`, {
      cache: "no-store",
      credentials: "include",
    });
    if (res.status === 401 || res.status === 403) {
      window.location.assign(`/admin/login?next=/admin/bookings/${booking.id}`);
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setBooking(data.booking);
      setChecks(data.availabilityChecks ?? []);
    }
  }, [booking.id]);

  const totalPayable =
    Number(quote.subtotal) +
    Number(quote.taxAmount) +
    Number(quote.deliveryCharge) +
    Number(quote.securityDeposit) -
    Number(quote.discountAmount);

  async function handleApprove(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/bookings/${booking.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(quote),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Approval failed.");
        return;
      }
      toast.success("Request approved. Payment options sent to customer.");
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectReason.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/bookings/${booking.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reason: rejectReason }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Rejection failed.");
        return;
      }
      toast.success("Request rejected and customer notified.");
      setRejectOpen(false);
      await reload();
    } finally {
      setBusy(false);
    }
  }

  async function handleShipmentUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const payload = {
      status: String(fd.get("status") || shipForm.status),
      shippingPartner: String(fd.get("shippingPartner") ?? shipForm.shippingPartner),
      trackingNumber: String(fd.get("trackingNumber") ?? shipForm.trackingNumber),
      dispatchDate: shipForm.dispatchDate,
      expectedDeliveryDate: String(
        fd.get("expectedDeliveryDate") ?? shipForm.expectedDeliveryDate
      ),
      remarks: String(fd.get("remarks") ?? shipForm.remarks),
      inspectionNotes: String(fd.get("inspectionNotes") ?? shipForm.inspectionNotes),
    };
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/bookings/${booking.id}/shipment`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Fulfilment update failed.");
        return;
      }
      toast.success("Shipment & lifecycle updated.");
      await reload();
    } finally {
      setBusy(false);
    }
  }

  const allSufficient = checks.every((c) => c.sufficient);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="corner-card rounded-md bg-white p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[15px] font-bold">{booking.requestCode}</span>
            <BookingTypeBadge type={booking.bookingType} />
            <BookingStatusBadge status={booking.status} />
            <PaymentStatusBadge status={booking.paymentStatus} />
          </div>
          <p className="text-[13px] text-[#516276]">
            Submitted {formatDateTime(booking.createdAt)} · Customer:{" "}
            <strong className="text-[#0b192c]">{booking.customerName}</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {["PENDING_ADMIN_VERIFICATION", "APPROVED_PAYMENT_PENDING"].includes(
            booking.status
          ) && (
            <button
              type="button"
              onClick={() => setRejectOpen(true)}
              className="btn-secondary !py-2 !px-3.5 !text-[12px] !text-red-700 !border-red-200 hover:!bg-red-50"
            >
              <XCircle className="w-4 h-4" />
              Reject Request
            </button>
          )}
        </div>
      </div>

      {/* Booked Products Preview */}
      <div className="corner-card rounded-md bg-white p-5 space-y-3">
        <h2 className="text-[15px] font-semibold">
          Booked Products Preview ({booking.items.length})
        </h2>
        <div className="divide-y divide-black/[0.06]">
          {booking.items.map((item) => (
            <div
              key={item.id}
              className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={item.product.images[0]?.url || "/images/product-1.jpg"}
                  alt={item.product.name}
                  className="w-16 h-12 object-cover rounded border border-black/10 shrink-0 bg-[#e5d8c0]"
                />
                <div className="min-w-0">
                  <p className="font-semibold text-[14px] text-[#0b192c]">
                    {item.product.name}{" "}
                    <span className="font-mono text-[12px] text-[#516276]">
                      ({item.product.sku})
                    </span>
                  </p>
                  <p className="text-[12px] text-[#516276]">
                    Qty: <strong>{item.quantity}</strong> · Live
                    Available: <strong>{item.product.inventory?.availableQuantity ?? 0}</strong> /{" "}
                    {item.product.inventory?.totalQuantity ?? 0}
                  </p>
                  <p className="text-[12px] text-[#3e5268]">
                    {item.unitPrice !== null ? `Unit: ${formatCurrency(item.unitPrice)}` : ""}
                    {item.lineTotal !== null ? ` · Total: ${formatCurrency(item.lineTotal)}` : ""}
                    {item.securityDeposit !== null && item.securityDeposit > 0
                      ? ` · Deposit: ${formatCurrency(item.securityDeposit)}`
                      : ""}
                  </p>
                </div>
              </div>
              <a
                href={`/products/${item.product.slug}?preview=1`}
                target="_blank"
                rel="noreferrer"
                className="btn-secondary !py-1.5 !px-3 !text-[12px] no-underline shrink-0"
              >
                <Eye className="w-3.5 h-3.5" />
                Preview Product
              </a>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* LEFT: Details + Availability */}
        <div className="xl:col-span-5 space-y-6">
          <div className="corner-card rounded-md bg-white p-5 space-y-3">
            <h2 className="text-[15px] font-semibold">Live Inventory Availability Check</h2>
            {checks.map((c) => (
              <div
                key={c.productId}
                className={`p-4 rounded-md border text-[13px] ${
                  c.sufficient
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-red-50 border-red-200 text-red-900"
                }`}
              >
                <div className="flex items-center gap-2 font-semibold">
                  {c.sufficient ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <AlertTriangle className="w-4 h-4" />
                  )}
                  {c.sufficient
                    ? "Sufficient inventory available"
                    : "Insufficient stock / conflict detected"}
                </div>
                <p className="mt-1">
                  Requested: <strong>{c.requestedQuantity}</strong> · Available
                  {c.mode === "RENT" ? ` (incl. ${c.bufferDays}d buffer)` : ""}:{" "}
                  <strong>{c.availableForWindow}</strong>
                </p>
                {c.conflicts.length > 0 && (
                  <ul className="mt-2 pt-2 border-t border-black/10 space-y-1 text-[12px]">
                    {c.conflicts.map((conf) => (
                      <li key={conf.bookingId}>
                        Conflict: <span className="font-mono">{conf.requestCode}</span> (Qty{" "}
                        {conf.quantity}, {formatDate(conf.startDate)}–{formatDate(conf.endDate)})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>

          <div className="corner-card rounded-md bg-white p-5 text-[13px] space-y-2">
            <h2 className="text-[15px] font-semibold mb-2">Customer &amp; Delivery</h2>
            <p>
              <span className="text-[#5c6e82]">Name:</span> {booking.customerName}
            </p>
            <p>
              <span className="text-[#5c6e82]">Email:</span> {booking.customerEmail}
            </p>
            <p>
              <span className="text-[#5c6e82]">Phone:</span> {booking.customerPhone}
            </p>
            <p>
              <span className="text-[#5c6e82]">Address:</span> {booking.deliveryAddress},{" "}
              {booking.city}, {booking.state} {booking.postalCode}
            </p>
            {booking.eventLocation && (
              <p>
                <span className="text-[#5c6e82]">Event Location:</span> {booking.eventLocation}
              </p>
            )}
          </div>

          {booking.rentalDetail && (
            <div className="corner-card rounded-md bg-white p-5 text-[13px] space-y-2">
              <h2 className="text-[15px] font-semibold mb-1">Rental Schedule</h2>
              <p>
                <span className="text-[#5c6e82]">Dates:</span>{" "}
                {formatDate(booking.rentalDetail.startDate)} →{" "}
                {formatDate(booking.rentalDetail.endDate)} ({booking.rentalDetail.durationDays}d)
              </p>
              <p>
                <span className="text-[#5c6e82]">Prep/Return Buffer:</span>{" "}
                {booking.rentalDetail.bufferDays} day(s)
              </p>
            </div>
          )}

          <div className="corner-card rounded-md bg-white p-5">
            <h2 className="text-[15px] font-semibold mb-3">Booking History</h2>
            <ol className="space-y-2.5 border-l border-black/15 pl-4 text-[12px]">
              {booking.statusHistory.map((h) => (
                <li key={h.id} className="relative">
                  <span className="absolute -left-[20px] top-1.5 w-2 h-2 rounded-full bg-[#dfc18b] border border-[#0b192c]" />
                  <p className="font-semibold text-[#0b192c]">{h.toStatus.replace(/_/g, " ")}</p>
                  {h.note && <p className="text-[#3e5268]">{h.note}</p>}
                  <p className="text-[#728194]">{formatDateTime(h.createdAt)}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* RIGHT: Quotation / Payments / Fulfilment / Notify */}
        <div className="xl:col-span-7 space-y-6">
          {booking.notes?.includes("[Custom Measurements:") && (() => {
            const rawMatch =
              booking.notes.match(/\[Custom Measurements:\s*([^\]]+)\]/)?.[1] || "";
            const cleanSize = rawMatch
              .split("|")[0]
              .replace(/\s*\([^)]*\)\s*/g, " ")
              .trim();
            const totalFromNote = rawMatch.match(/Total:\s*INR\s*([0-9.,]+)/i)?.[1];
            const numericTotal = totalFromNote
              ? Number(totalFromNote.replace(/,/g, ""))
              : booking.quotation
              ? booking.quotation.subtotal
              : booking.items.reduce((sum, item) => sum + (item.lineTotal ?? 0), 0);
            return (
              <div className="corner-card rounded-md border border-[#dfc18b] bg-[#dfc18b]/[0.12] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#0b192c]">
                    Customized Measurement Quotation
                  </h2>
                  <div className="flex items-center gap-2">
                    <a
                      href={`/admin/bookings/${encodeURIComponent(booking.id)}/quotation`}
                      className="btn-secondary !py-1.5 !px-3 !text-[12px] no-underline"
                    >
                      Preview Quote
                    </a>
                    <a
                      href={`/api/quotation/preview?bookingId=${encodeURIComponent(booking.id)}&format=html&from=admin`}
                      className="btn-secondary !py-1.5 !px-3 !text-[12px] no-underline"
                    >
                      Printable A4
                    </a>
                  </div>
                </div>
                <dl className="flex flex-wrap gap-6 text-[14px]">
                  <div>
                    <dt className="text-[11px] uppercase tracking-wider font-semibold text-[#8a6526]">
                      Size
                    </dt>
                    <dd className="font-semibold text-[#0b192c] mt-0.5">
                      {cleanSize || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wider font-semibold text-[#8a6526]">
                      Amount
                    </dt>
                    <dd className="font-semibold text-[#0b192c] mt-0.5">
                      {Number.isFinite(numericTotal) && numericTotal > 0
                        ? formatCurrency(numericTotal)
                        : "—"}
                    </dd>
                  </div>
                </dl>
              </div>
            );
          })()}

          {booking.status === "PENDING_ADMIN_VERIFICATION" && (
            <form
              onSubmit={handleApprove}
              className="corner-card rounded-md bg-white p-6 space-y-4"
            >
              <div>
                <h2 className="text-[17px] font-semibold">
                  Accept Booking Request &amp; Issue Quotation
                </h2>
                <p className="text-[13px] text-[#516276] mt-0.5">
                  Approving sets status to <strong>Approved - Payment Pending</strong> and sends
                  payment options to the customer.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12px] font-medium mb-1">Subtotal</label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={quote.subtotal}
                    onChange={(e) => setQuote({ ...quote, subtotal: Number(e.target.value) })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">Tax Amount</label>
                  <input
                    type="number"
                    min={0}
                    value={quote.taxAmount}
                    onChange={(e) => setQuote({ ...quote, taxAmount: Number(e.target.value) })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">Delivery Charge</label>
                  <input
                    type="number"
                    min={0}
                    value={quote.deliveryCharge}
                    onChange={(e) =>
                      setQuote({ ...quote, deliveryCharge: Number(e.target.value) })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">Security Deposit</label>
                  <input
                    type="number"
                    min={0}
                    value={quote.securityDeposit}
                    onChange={(e) =>
                      setQuote({ ...quote, securityDeposit: Number(e.target.value) })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">Discount</label>
                  <input
                    type="number"
                    min={0}
                    value={quote.discountAmount}
                    onChange={(e) =>
                      setQuote({ ...quote, discountAmount: Number(e.target.value) })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium mb-1">Payment Deadline</label>
                  <input
                    type="date"
                    required
                    value={quote.paymentDeadline}
                    onChange={(e) =>
                      setQuote({ ...quote, paymentDeadline: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12px] font-medium mb-1">
                  Payment Instructions *
                </label>
                <textarea
                  rows={3}
                  required
                  value={quote.paymentInstructions}
                  onChange={(e) =>
                    setQuote({ ...quote, paymentInstructions: e.target.value })
                  }
                  className="input-field"
                />
              </div>

              <div className="p-4 rounded-md bg-[#f6f0e4] border border-black/10 flex items-center justify-between">
                <span className="text-[13px] font-medium text-[#3e5268]">Total Payable</span>
                <span className="text-[20px] font-bold text-[#0b192c]">
                  {formatCurrency(totalPayable)}
                </span>
              </div>

              <button
                type="submit"
                disabled={busy || !allSufficient}
                className="btn-accent w-full !py-3"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Accept Booking Request (Send Quotation)
              </button>
            </form>
          )}

          {/* Quotation Summary Preview when already issued */}
          {booking.quotation && booking.status !== "PENDING_ADMIN_VERIFICATION" && (
            <div className="corner-card rounded-md bg-white p-6 space-y-3">
              <h2 className="text-[16px] font-semibold">Issued Quotation Preview</h2>
              <dl className="divide-y divide-black/[0.06] text-[13px]">
                <div className="py-1.5 flex justify-between">
                  <dt className="text-[#516276]">Subtotal</dt>
                  <dd className="font-medium">{formatCurrency(booking.quotation.subtotal)}</dd>
                </div>
                <div className="py-1.5 flex justify-between">
                  <dt className="text-[#516276]">Tax</dt>
                  <dd className="font-medium">{formatCurrency(booking.quotation.taxAmount)}</dd>
                </div>
                <div className="py-1.5 flex justify-between">
                  <dt className="text-[#516276]">Delivery Charge</dt>
                  <dd className="font-medium">
                    {formatCurrency(booking.quotation.deliveryCharge)}
                  </dd>
                </div>
                {booking.quotation.securityDeposit > 0 && (
                  <div className="py-1.5 flex justify-between">
                    <dt className="text-[#516276]">Security Deposit</dt>
                    <dd className="font-medium">
                      {formatCurrency(booking.quotation.securityDeposit)}
                    </dd>
                  </div>
                )}
                {booking.quotation.discountAmount > 0 && (
                  <div className="py-1.5 flex justify-between text-emerald-700">
                    <dt>Discount</dt>
                    <dd>-{formatCurrency(booking.quotation.discountAmount)}</dd>
                  </div>
                )}
                <div className="py-2 flex justify-between text-[15px] font-bold">
                  <dt>Total Payable</dt>
                  <dd>{formatCurrency(booking.quotation.totalPayable)}</dd>
                </div>
                {(() => {
                  const sum = calculatePaymentSummary(
                    booking.quotation.totalPayable,
                    booking.payments.map((p) => ({
                      amount: Number(p.amount),
                      status: p.status,
                    }))
                  );
                  if (sum.verifiedPaid <= 0) return null;
                  return (
                    <>
                      <div className="py-1.5 flex justify-between text-emerald-700">
                        <dt>Paid (Verified)</dt>
                        <dd className="font-semibold">{formatCurrency(sum.verifiedPaid)}</dd>
                      </div>
                      <div className="py-1.5 flex justify-between font-semibold">
                        <dt className={sum.remainingBalance > 0 ? "text-amber-800" : "text-emerald-700"}>
                          {sum.remainingBalance > 0 ? "Remaining Balance Due" : "Settlement"}
                        </dt>
                        <dd className={sum.remainingBalance > 0 ? "text-amber-800" : "text-emerald-700"}>
                          {sum.remainingBalance > 0
                            ? formatCurrency(sum.remainingBalance)
                            : "Paid in Full"}
                        </dd>
                      </div>
                    </>
                  );
                })()}
              </dl>
              <p className="text-[12px] text-[#516276]">
                Deadline: <strong>{formatDate(booking.quotation.paymentDeadline)}</strong>
              </p>
            </div>
          )}

          {filterVisiblePayments(booking.payments).length > 0 && (
            <div className="corner-card rounded-md bg-white p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[16px] font-semibold">Payments</h2>
                <Link
                  href="/admin/payments"
                  className="btn-secondary !py-1.5 !px-3.5 !text-[12px]"
                >
                  Open Payment Verification
                </Link>
              </div>
              {filterVisiblePayments(booking.payments).map((p) => (
                <div
                  key={p.id}
                  className="p-3.5 rounded-md border border-black/10 bg-[#f6f0e4] flex items-center justify-between text-[13px]"
                >
                  <div>
                    <p className="font-semibold">
                      {formatCurrency(p.amount)} · Ref: {p.transactionReference || "—"}
                    </p>
                    <p className="text-[12px] text-[#516276]">{formatPaymentMethodLabel(p)}</p>
                    {p.remarks && <p className="text-[11.5px] text-[#3e5268]">{p.remarks}</p>}
                  </div>
                  <PaymentStatusBadge status={p.status} />
                </div>
              ))}
            </div>
          )}

          {(booking.paymentStatus === "PAYMENT_VERIFIED" ||
            [
              "CONFIRMED",
              "PROCESSING",
              "SHIPPED",
              "DELIVERED",
              "RENTAL_ACTIVE",
              "RETURNED",
              "COMPLETED",
            ].includes(booking.status)) && (
            <form
              id="fulfilment"
              method="POST"
              action={`/api/admin/bookings/${booking.id}/shipment`}
              onSubmit={handleShipmentUpdate}
              className="corner-card rounded-md bg-white p-6 space-y-4 scroll-mt-24"
            >
              <input
                type="hidden"
                name="returnTo"
                value={`/admin/bookings/${booking.id}#fulfilment`}
              />
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#8a6526]" />
                <h2 className="text-[16px] font-semibold">
                  {booking.bookingType === "RENT"
                    ? "Dispatch, Installation & Rental Lifecycle"
                    : "Shipment & Delivery Management"}
                </h2>
              </div>

              {initialFulfilmentUpdated && (
                <div
                  role="status"
                  className="p-3 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900 text-[13px] font-medium"
                >
                  Fulfilment &amp; shipment status updated! Customer notified.
                </div>
              )}
              {initialFulfilmentError && (
                <div
                  role="alert"
                  className="p-3 rounded-md border border-red-200 bg-red-50 text-red-800 text-[13px] font-medium"
                >
                  {initialFulfilmentError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ship-status" className="block text-[12px] font-medium mb-1">
                    Status
                  </label>
                  <select
                    id="ship-status"
                    name="status"
                    value={shipForm.status}
                    onChange={(e) => setShipForm({ ...shipForm, status: e.target.value })}
                    className="input-field bg-white appearance-auto cursor-pointer"
                  >
                    {(booking.bookingType === "RENT"
                      ? RENT_SHIPMENT_STAGES
                      : BUY_SHIPMENT_STAGES
                    ).map((st) => (
                      <option key={st} value={st}>
                        {SHIPMENT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ship-partner" className="block text-[12px] font-medium mb-1">
                    Shipping Partner
                  </label>
                  <input
                    id="ship-partner"
                    name="shippingPartner"
                    type="text"
                    value={shipForm.shippingPartner}
                    onChange={(e) =>
                      setShipForm({ ...shipForm, shippingPartner: e.target.value })
                    }
                    className="input-field"
                    placeholder="<LOGISTICS_PARTNER>"
                  />
                </div>
                <div>
                  <label htmlFor="ship-tracking" className="block text-[12px] font-medium mb-1">
                    Tracking Number
                  </label>
                  <input
                    id="ship-tracking"
                    name="trackingNumber"
                    type="text"
                    value={shipForm.trackingNumber}
                    onChange={(e) =>
                      setShipForm({ ...shipForm, trackingNumber: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="ship-eta" className="block text-[12px] font-medium mb-1">
                    Expected Delivery Date
                  </label>
                  <input
                    id="ship-eta"
                    name="expectedDeliveryDate"
                    type="date"
                    value={shipForm.expectedDeliveryDate}
                    onChange={(e) =>
                      setShipForm({ ...shipForm, expectedDeliveryDate: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ship-remarks" className="block text-[12px] font-medium mb-1">
                  Delivery Remarks
                </label>
                <textarea
                  id="ship-remarks"
                  name="remarks"
                  rows={2}
                  value={shipForm.remarks}
                  onChange={(e) => setShipForm({ ...shipForm, remarks: e.target.value })}
                  className="input-field"
                />
              </div>

              {booking.bookingType === "RENT" && (
                <div>
                  <label htmlFor="ship-inspection" className="block text-[12px] font-medium mb-1">
                    Inspection Notes (for Return / Close)
                  </label>
                  <input
                    id="ship-inspection"
                    name="inspectionNotes"
                    type="text"
                    value={shipForm.inspectionNotes}
                    onChange={(e) =>
                      setShipForm({ ...shipForm, inspectionNotes: e.target.value })
                    }
                    className="input-field"
                  />
                </div>
              )}

              <button type="submit" disabled={busy} className="btn-primary">
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                Update Fulfilment Status
              </button>
            </form>
          )}

          {/* Direct Admin Response Notification to Customer */}
          <div className="corner-card rounded-md bg-white p-6 space-y-4">
            <div>
              <h2 className="text-[16px] font-semibold text-[#0b192c]">
                Send Notification to Customer
              </h2>
              <p className="text-[12px] text-[#516276] mt-0.5">
                Send a direct response message to <strong>{booking.customerName}</strong> (
                {booking.customerEmail}) in the customer portal notification bell and{" "}
                <code className="text-[11px]">/notifications</code>.
              </p>
            </div>
            {initialNotified && (
              <div className="p-3 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900 text-[13px]">
                Notification sent to customer portal!
              </div>
            )}
            {initialNotifyError && (
              <div className="p-3 rounded-md border border-red-200 bg-red-50 text-red-800 text-[13px]">
                {initialNotifyError}
              </div>
            )}
            <form
              method="POST"
              action={`/api/admin/bookings/${booking.id}/notify`}
              className="space-y-3"
            >
              <div>
                <label className="block text-[12px] font-medium mb-1">Notification Title</label>
                <input
                  name="title"
                  type="text"
                  required
                  defaultValue="Administrator Response"
                  className="input-field"
                  placeholder="e.g. Verification Update / Payment Reminder"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Response Message *</label>
                <textarea
                  name="message"
                  rows={3}
                  required
                  className="input-field"
                  placeholder="Enter your update or response for the customer..."
                />
              </div>
              <button type="submit" className="btn-accent !py-2">
                Send Notification to Customer
              </button>
            </form>
          </div>

          <div className="corner-card rounded-md bg-white p-5 space-y-2 text-[12.5px] text-[#3e5268]">
            <h3 className="text-[13px] font-semibold uppercase tracking-wide text-[#0b192c]">
              {TERMS_AND_CONDITIONS_TITLE}
            </h3>
            <div className="space-y-1 leading-relaxed">
              {TERMS_AND_CONDITIONS_LINES.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Reject Dialog */}
      {rejectOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleReject}
            className="corner-card w-full max-w-md rounded-md bg-white p-6 space-y-4"
          >
            <h3 className="text-[18px] font-semibold">Reject Booking Request</h3>
            <p className="text-[13px] text-[#3e5268]">
              Provide a clear reason. The customer will be notified immediately.
            </p>
            <textarea
              rows={3}
              required
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="input-field"
              placeholder="Reason for rejection..."
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectOpen(false)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-primary !bg-red-700 !border-red-700 hover:!bg-red-800 hover:!text-white"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
