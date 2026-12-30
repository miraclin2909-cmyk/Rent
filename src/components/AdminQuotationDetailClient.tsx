"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Lock,
  Tag,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { calculateInclusiveRentalDays } from "@/lib/rental-dates";
import { NEW_NOTIFICATION_EVENT } from "@/components/MarkNotificationsReadOnOpen";
import { TERMS_AND_CONDITIONS_LINES, TERMS_AND_CONDITIONS_TITLE } from "@/lib/terms";
import type { QuotationRequestRecord } from "@/lib/quotation-requests-store";

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function AdminQuotationDetailClient({
  initialQuotation,
}: {
  initialQuotation: QuotationRequestRecord;
}) {
  const [q, setQ] = useState<QuotationRequestRecord>(initialQuotation);
  const initialUnitPrice = q.confirmedUnitPrice ?? q.requestedUnitPrice;
  const initialDailyRate = q.confirmedDailyRate ?? q.dailyRatePerStandardUnit ?? 0;
  const initialDeposit = q.confirmedSecurityDeposit ?? 0;
  const initialDiscountVal = q.confirmedDiscountValue ?? 0;

  const [unitPriceInput, setUnitPriceInput] = useState<string>(String(initialUnitPrice));
  const [dailyRateInput, setDailyRateInput] = useState<string>(String(initialDailyRate));
  const [securityDepositInput, setSecurityDepositInput] = useState<string>(String(initialDeposit));
  const [discountType, setDiscountType] = useState<"AMOUNT" | "PERCENT">(
    q.confirmedDiscountType === "PERCENT" ? "PERCENT" : "AMOUNT"
  );
  const [discountValueInput, setDiscountValueInput] = useState<string>(String(initialDiscountVal));
  const [adminRemarks, setAdminRemarks] = useState<string>(q.adminRemarks ?? "");
  const [rejectReason, setRejectReason] = useState<string>("");
  const [showReject, setShowReject] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const unitPrice = Math.max(0, Number(unitPriceInput) || 0);
  const dailyRate = Math.max(0, Number(dailyRateInput) || 0);
  const securityDeposit = Math.max(0, Number(securityDepositInput) || 0);
  const discountValue = Math.max(0, Number(discountValueInput) || 0);
  const isStandardProductRental =
    q.requestType !== "PURCHASE" && (q.standardUnitsCount ?? 1) === 1;

  const taxRate = q.taxRatePercent ?? 18;
  const isPurchase = q.requestType === "PURCHASE";
  const isAccepted = q.customerDecision === "ACCEPTED" || Boolean(q.bookingRequestId);
  const isDeclined = q.customerDecision === "DECLINED";
  const isLocked = isAccepted;

  // Refresh customer decision / booking linkage silently when a new admin notification arrives
  useEffect(() => {
    async function handleNewNotif(e: Event) {
      const detail = (e as CustomEvent<{ portal?: string }>).detail;
      if (detail?.portal !== "admin") return;
      try {
        const res = await fetch(`/api/admin/quotation-requests/${q.id}`, {
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.quotation) {
          const fresh = data.quotation as QuotationRequestRecord;
          setQ((prev) => ({
            ...prev,
            status: fresh.status,
            customerDecision: fresh.customerDecision,
            customerDecisionAt: fresh.customerDecisionAt,
            customerDeclineReason: fresh.customerDeclineReason,
            bookingRequestId: fresh.bookingRequestId,
            bookingRequestCode: fresh.bookingRequestCode,
            reviewedAt: fresh.reviewedAt,
          }));
        }
      } catch {
        // Ignore transient errors
      }
    }
    window.addEventListener(NEW_NOTIFICATION_EVENT, handleNewNotif);
    return () => window.removeEventListener(NEW_NOTIFICATION_EVENT, handleNewNotif);
  }, [q.id]);

  // Purchase: subtotal = unitPrice × qty; discount applied before GST; NO deposit
  const purchaseSubtotal = round2(Math.max(0, unitPrice) * q.quantity);
  const normalizedDiscountValue =
    discountType === "PERCENT"
      ? Math.min(100, Math.max(0, Number(discountValue) || 0))
      : Math.max(0, Number(discountValue) || 0);
  const purchaseDiscount =
    discountType === "PERCENT"
      ? round2((purchaseSubtotal * normalizedDiscountValue) / 100)
      : round2(Math.min(purchaseSubtotal, normalizedDiscountValue));
  const purchaseTaxable = round2(Math.max(0, purchaseSubtotal - purchaseDiscount));
  const purchaseGst = round2((purchaseTaxable * taxRate) / 100);
  const purchaseFinal = round2(purchaseTaxable + purchaseGst);

  // Rental: subtotal = dailyRate × standardUnits × days × qty; discount applied before GST; deposit confirmed by admin
  const stdUnits = q.standardUnitsCount ?? 1;
  const days =
    q.status === "PENDING_ADMIN_REVIEW" && q.startDate && q.endDate
      ? Math.max(1, calculateInclusiveRentalDays(q.startDate, q.endDate))
      : Math.max(1, q.rentalDays ?? calculateInclusiveRentalDays(q.startDate, q.endDate));
  const rentalSubtotal = round2(Math.max(0, dailyRate) * stdUnits * days * q.quantity);
  const rentalDiscount =
    discountType === "PERCENT"
      ? round2((rentalSubtotal * normalizedDiscountValue) / 100)
      : round2(Math.min(rentalSubtotal, normalizedDiscountValue));
  const rentalTaxable = round2(Math.max(0, rentalSubtotal - rentalDiscount));
  const rentalGst = round2((rentalTaxable * taxRate) / 100);
  const rentalDeposit = round2(Math.max(0, securityDeposit));
  const rentalFinal = round2(rentalTaxable + rentalGst + rentalDeposit);

  const activeDiscount = isPurchase ? purchaseDiscount : rentalDiscount;
  const activeTaxable = isPurchase ? purchaseTaxable : rentalTaxable;

  async function handleApprove(e: React.FormEvent) {
    e.preventDefault();
    if (isLocked) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/quotation-requests/${q.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(
          isPurchase
            ? {
                decision: "APPROVE",
                unitPrice,
                discountType,
                discountValue: normalizedDiscountValue,
                adminRemarks,
              }
            : {
                decision: "APPROVE",
                dailyRate,
                securityDeposit: rentalDeposit,
                discountType,
                discountValue: normalizedDiscountValue,
                adminRemarks,
              }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Could not confirm quotation.");
        return;
      }
      setQ(data.quotation);
      setDiscountType(data.quotation.confirmedDiscountType === "PERCENT" ? "PERCENT" : "AMOUNT");
      setDiscountValueInput(String(data.quotation.confirmedDiscountValue ?? 0));
      toast.success(`Quotation ${q.requestCode} confirmed and customer notified.`);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (isLocked) return;
    if (!rejectReason.trim()) {
      toast.error("Please provide a rejection reason.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/admin/quotation-requests/${q.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          decision: "REJECT",
          adminRemarks: rejectReason.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Could not reject quotation request.");
        return;
      }
      setQ(data.quotation);
      setShowReject(false);
      toast.success(`Quotation ${q.requestCode} rejected.`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/admin/quotations"
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#3e5268] hover:text-[#0b192c] no-underline"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Quotation Requests
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex px-3 py-1 rounded-full text-[12px] font-semibold border ${
              q.status === "APPROVED_QUOTED"
                ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                : q.status === "REJECTED"
                ? "bg-red-50 text-red-800 border-red-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            {q.status === "APPROVED_QUOTED"
              ? "Admin Approved / Quoted"
              : q.status === "REJECTED"
              ? "Admin Rejected"
              : "Pending Admin Review"}
          </span>
          {isAccepted && (
            <span className="inline-flex px-3 py-1 rounded-full text-[12px] font-semibold border bg-emerald-100 text-emerald-900 border-emerald-300">
              Customer Accepted
            </span>
          )}
          {isDeclined && (
            <span className="inline-flex px-3 py-1 rounded-full text-[12px] font-semibold border bg-neutral-100 text-neutral-800 border-neutral-300">
              Customer Declined
            </span>
          )}
        </div>
      </div>

      {/* Processed Decision & Customer Response Summary */}
      {q.status !== "PENDING_ADMIN_REVIEW" && (
        <div
          className={`corner-card rounded-md p-5 border ${
            q.status === "REJECTED"
              ? "border-red-200 bg-red-50/70"
              : isAccepted
              ? "border-emerald-300 bg-emerald-50/70"
              : "border-[#dfc18b] bg-[#f6f0e4]/70"
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5 text-[13.5px]">
              <p className="text-[11px] uppercase tracking-[0.1em] font-bold text-[#0b192c] inline-flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-[#8a6526]" />
                Previous Decision &amp; Customer Status
              </p>
              <p className="text-[#0b192c]">
                <strong>Admin Decision:</strong>{" "}
                {q.status === "APPROVED_QUOTED" ? (
                  <span className="text-emerald-800 font-semibold">
                    Approved &amp; Confirmed ({formatCurrency(q.confirmedTotal ?? q.estimatedTotal)})
                  </span>
                ) : (
                  <span className="text-red-800 font-semibold">Rejected</span>
                )}
                {q.reviewedAt ? ` · ${formatDateTime(q.reviewedAt)}` : ""}
              </p>
              {q.adminRemarks && (
                <p className="text-[#3e5268]">
                  <strong>{q.status === "REJECTED" ? "Rejection Reason" : "Admin Remarks"}:</strong>{" "}
                  {q.adminRemarks}
                </p>
              )}
              {q.status === "APPROVED_QUOTED" && (
                <p className="text-[#0b192c] inline-flex items-center gap-1.5">
                  <strong>Customer Response:</strong>{" "}
                  {isAccepted ? (
                    <span className="inline-flex items-center gap-1 text-emerald-800 font-semibold">
                      <CheckCircle2 className="w-4 h-4" />
                      Accepted
                      {q.customerDecisionAt ? ` on ${formatDateTime(q.customerDecisionAt)}` : ""}
                    </span>
                  ) : isDeclined ? (
                    <span className="inline-flex items-center gap-1 text-neutral-800 font-semibold">
                      <XCircle className="w-4 h-4" />
                      Declined
                      {q.customerDecisionAt ? ` on ${formatDateTime(q.customerDecisionAt)}` : ""}
                      {q.customerDeclineReason ? ` — Reason: ${q.customerDeclineReason}` : ""}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                      <Clock className="w-4 h-4" />
                      Awaiting customer response
                    </span>
                  )}
                </p>
              )}
            </div>

            {q.bookingRequestId && (
              <Link
                href={`/admin/bookings/${q.bookingRequestId}`}
                className="btn-primary shrink-0 no-underline"
              >
                Open Booking {q.bookingRequestCode || ""}
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* LEFT: Customer & Product Details */}
        <div className="xl:col-span-5 space-y-5">
          <div className="corner-card rounded-md bg-white p-5 space-y-3 text-[13.5px]">
            <h2 className="text-[15px] font-semibold text-[#0b192c]">Customer Details</h2>
            <p>
              <span className="text-[#5c6e82]">Name:</span>{" "}
              <strong className="text-[#0b192c]">{q.customerName}</strong>
            </p>
            <p>
              <span className="text-[#5c6e82]">Email:</span> {q.customerEmail}
            </p>
            <p>
              <span className="text-[#5c6e82]">Phone:</span> {q.customerPhone || "—"}
            </p>
            {q.companyName && (
              <p>
                <span className="text-[#5c6e82]">Company:</span> {q.companyName}
              </p>
            )}
            {(q.deliveryAddress || q.eventLocation) && (
              <p>
                <span className="text-[#5c6e82]">Address:</span>{" "}
                {q.deliveryAddress || q.eventLocation}
              </p>
            )}
            {q.pincode && (
              <p>
                <span className="text-[#5c6e82]">Pincode:</span>{" "}
                <strong className="font-mono text-[#0b192c]">{q.pincode}</strong>
              </p>
            )}
            <p>
              <span className="text-[#5c6e82]">Submitted:</span> {formatDateTime(q.createdAt)}
            </p>
            {q.customerNotes && (
              <p className="pt-2 border-t border-black/[0.06] text-[#3e5268]">
                <span className="text-[#5c6e82]">Customer Notes:</span> {q.customerNotes}
              </p>
            )}
          </div>

          <div className="corner-card rounded-md bg-white p-5 space-y-3 text-[13.5px]">
            <h2 className="text-[15px] font-semibold text-[#0b192c]">Product &amp; Request Info</h2>
            <div className="flex items-center gap-3">
              <img
                src={q.productImageUrl || "/images/product-1.jpg"}
                alt=""
                className="w-16 h-12 object-cover rounded border border-black/10 shrink-0"
              />
              <div>
                <p className="font-semibold text-[#0b192c]">{q.productName}</p>
                <p className="text-[12px] font-mono text-[#5c6e82]">{q.productSku}</p>
              </div>
            </div>
            <dl className="divide-y divide-black/[0.06] pt-2">
              <div className="py-2 flex justify-between">
                <dt className="text-[#5c6e82]">Request Type</dt>
                <dd className="font-semibold text-[#0b192c]">
                  {isPurchase ? "Purchase" : "Rental"}
                </dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#5c6e82]">Requested Quantity</dt>
                <dd className="font-semibold text-[#0b192c]">{q.quantity}</dd>
              </div>
              {!isPurchase && (
                <>
                  <div className="py-2 flex justify-between">
                    <dt className="text-[#5c6e82]">Rental Dates</dt>
                    <dd className="font-medium text-[#0b192c]">
                      {formatDate(q.startDate)} → {formatDate(q.endDate)} ({days}d)
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-[#5c6e82]">
                      {isStandardProductRental ? "Standard Size" : "Requested Dimensions"}
                    </dt>
                    <dd className="font-medium text-[#0b192c]">
                      {q.requestedWidth} × {q.requestedHeight} {q.measurementUnit || "ft"}
                    </dd>
                  </div>
                  {!isStandardProductRental && (
                    <div className="py-2 flex justify-between">
                      <dt className="text-[#5c6e82]">Standard Units</dt>
                      <dd className="font-medium text-[#0b192c]">{q.standardUnitsCount ?? 1}</dd>
                    </div>
                  )}
                  {q.eventLocation && (
                    <div className="py-2 flex justify-between">
                      <dt className="text-[#5c6e82]">Event Location</dt>
                      <dd className="font-medium text-[#0b192c]">{q.eventLocation}</dd>
                    </div>
                  )}
                </>
              )}
              <div className="py-2 flex justify-between">
                <dt className="text-[#5c6e82]">Requested Subtotal</dt>
                <dd className="font-semibold">{formatCurrency(q.estimatedSubtotal)}</dd>
              </div>
              <div className="py-2 flex justify-between">
                <dt className="text-[#5c6e82]">Requested Total (incl. GST)</dt>
                <dd className="font-semibold">{formatCurrency(q.estimatedTotal)}</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* RIGHT: Admin Pricing Confirmation Form */}
        <div className="xl:col-span-7 space-y-5">
          <form onSubmit={handleApprove} className="corner-card rounded-md bg-white p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-[17px] font-semibold text-[#0b192c]">
                  {isPurchase
                    ? "Confirm Purchase Quotation Pricing"
                    : "Confirm Rental Quotation Pricing"}
                </h2>
                <p className="text-[13px] text-[#516276] mt-0.5">
                  {isLocked
                    ? "This quotation has been accepted by the customer and converted to a booking request. Pricing is now locked."
                    : isPurchase
                    ? "Confirm or modify the unit purchase price. Subtotal and GST update dynamically. No security deposit applies to purchases."
                    : isStandardProductRental
                    ? "Confirm or modify the daily rental rate for this standard product and specify the refundable security deposit."
                    : "Confirm or modify the daily rate per standard unit and specify the refundable security deposit."}
                </p>
              </div>
              {isLocked && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#0b192c] text-[#dfc18b]">
                  <Lock className="w-3 h-3" />
                  Locked
                </span>
              )}
            </div>

            {isPurchase ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[12px] font-semibold text-[#0b192c] mb-1">
                    Requested Quantity
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={String(q.quantity)}
                    className="input-field bg-[#f6f0e4] font-semibold"
                  />
                </div>
                <div>
                  <label
                    htmlFor="adm-unit-price"
                    className="block text-[12px] font-semibold text-[#0b192c] mb-1"
                  >
                    Unit Purchase Price (INR) *
                  </label>
                  <input
                    id="adm-unit-price"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    disabled={isLocked}
                    value={unitPriceInput}
                    onChange={(e) => setUnitPriceInput(e.target.value)}
                    className={`input-field ${isLocked ? "bg-[#f6f0e4] opacity-80" : ""}`}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="adm-daily-rate"
                    className="block text-[12px] font-semibold text-[#0b192c] mb-1"
                  >
                    {isStandardProductRental
                      ? "Daily Rate / Unit (INR) *"
                      : "Daily Rate / Standard Unit (INR) *"}
                  </label>
                  <input
                    id="adm-daily-rate"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    disabled={isLocked}
                    value={dailyRateInput}
                    onChange={(e) => setDailyRateInput(e.target.value)}
                    className={`input-field ${isLocked ? "bg-[#f6f0e4] opacity-80" : ""}`}
                  />
                </div>
                <div>
                  <label
                    htmlFor="adm-deposit"
                    className="block text-[12px] font-semibold text-[#0b192c] mb-1"
                  >
                    Security Deposit (INR, refundable)
                  </label>
                  <input
                    id="adm-deposit"
                    type="number"
                    min={0}
                    step="0.01"
                    disabled={isLocked}
                    value={securityDepositInput}
                    onChange={(e) => setSecurityDepositInput(e.target.value)}
                    className={`input-field ${isLocked ? "bg-[#f6f0e4] opacity-80" : ""}`}
                  />
                </div>
              </div>
            )}

            {/* Discount Controls (Purchase & Rental) */}
            <div className="rounded-md border border-black/10 bg-[#f6f0e4]/35 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-[#0b192c]">
                  <Tag className="w-3.5 h-3.5 text-[#8a6526]" />
                  Discount (Optional)
                </span>
                {activeDiscount > 0 && (
                  <span className="text-[12px] font-semibold text-emerald-700">
                    Saving {formatCurrency(activeDiscount)}
                    {discountType === "PERCENT" ? ` (${normalizedDiscountValue}%)` : ""}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="adm-discount-type"
                    className="block text-[11.5px] font-medium text-[#3e5268] mb-1"
                  >
                    Discount Type
                  </label>
                  <select
                    id="adm-discount-type"
                    disabled={isLocked}
                    value={discountType}
                    onChange={(e) => {
                      const next = e.target.value === "PERCENT" ? "PERCENT" : "AMOUNT";
                      setDiscountType(next);
                      if (next === "PERCENT" && discountValue > 100) {
                        setDiscountValueInput("100");
                      }
                    }}
                    className={`input-field ${isLocked ? "bg-[#f6f0e4] opacity-80" : "bg-white"}`}
                  >
                    <option value="AMOUNT">Fixed Amount (INR ₹)</option>
                    <option value="PERCENT">Percentage (%)</option>
                  </select>
                </div>
                <div>
                  <label
                    htmlFor="adm-discount-value"
                    className="block text-[11.5px] font-medium text-[#3e5268] mb-1"
                  >
                    {discountType === "PERCENT" ? "Discount Percentage (%)" : "Discount Amount (INR)"}
                  </label>
                  <input
                    id="adm-discount-value"
                    type="number"
                    min={0}
                    max={discountType === "PERCENT" ? 100 : undefined}
                    step="0.01"
                    disabled={isLocked}
                    value={discountValueInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        setDiscountValueInput("");
                        return;
                      }
                      const val = Number(raw);
                      if (!Number.isFinite(val) || val < 0) return;
                      if (discountType === "PERCENT" && val > 100) {
                        setDiscountValueInput("100");
                        return;
                      }
                      setDiscountValueInput(raw);
                    }}
                    className={`input-field ${isLocked ? "bg-[#f6f0e4] opacity-80" : "bg-white"}`}
                    placeholder={discountType === "PERCENT" ? "0 - 100" : "0.00"}
                  />
                </div>
              </div>
            </div>

            {/* Dynamic Totals */}
            <div className="rounded-md border border-[#dfc18b] bg-[#f6f0e4]/70 p-4">
              <dl className="divide-y divide-black/[0.06] text-[13.5px]">
                <div className="py-1.5 flex justify-between">
                  <dt className="text-[#3e5268]">Subtotal</dt>
                  <dd className="font-semibold text-[#0b192c]">
                    {formatCurrency(isPurchase ? purchaseSubtotal : rentalSubtotal)}
                  </dd>
                </div>
                {activeDiscount > 0 && (
                  <>
                    <div className="py-1.5 flex justify-between">
                      <dt className="text-emerald-800 font-medium">
                        Discount
                        {discountType === "PERCENT" ? ` (${normalizedDiscountValue}%)` : ""}
                      </dt>
                      <dd className="font-semibold text-emerald-700">
                        − {formatCurrency(activeDiscount)}
                      </dd>
                    </div>
                    <div className="py-1.5 flex justify-between">
                      <dt className="text-[#3e5268]">Taxable Amount</dt>
                      <dd className="font-semibold text-[#0b192c]">
                        {formatCurrency(activeTaxable)}
                      </dd>
                    </div>
                  </>
                )}
                <div className="py-1.5 flex justify-between">
                  <dt className="text-[#3e5268]">GST ({taxRate}%)</dt>
                  <dd className="font-semibold text-[#0b192c]">
                    {formatCurrency(isPurchase ? purchaseGst : rentalGst)}
                  </dd>
                </div>
                {!isPurchase && (
                  <div className="py-1.5 flex justify-between">
                    <dt className="text-[#3e5268]">Security Deposit (Refundable)</dt>
                    <dd className="font-semibold text-[#0b192c]">
                      {formatCurrency(rentalDeposit)}
                    </dd>
                  </div>
                )}
                <div className="pt-2.5 flex justify-between text-[16px] font-bold text-[#0b192c]">
                  <dt>{isPurchase ? "Final Purchase Amount" : "Final Rental Amount"}</dt>
                  <dd className="text-[#8a6526]">
                    {formatCurrency(isPurchase ? purchaseFinal : rentalFinal)}
                  </dd>
                </div>
              </dl>
            </div>

            <div>
              <label
                htmlFor="adm-remarks"
                className="block text-[12px] font-semibold text-[#0b192c] mb-1"
              >
                Admin Remarks (visible to customer)
              </label>
              <textarea
                id="adm-remarks"
                rows={3}
                disabled={isLocked}
                value={adminRemarks}
                onChange={(e) => setAdminRemarks(e.target.value)}
                className={`input-field ${isLocked ? "bg-[#f6f0e4] opacity-80" : ""}`}
                placeholder="Validity period, delivery notes, or confirmation comments..."
              />
            </div>

            {isLocked ? (
              q.bookingRequestId ? (
                <Link
                  href={`/admin/bookings/${q.bookingRequestId}`}
                  className="btn-primary inline-flex no-underline"
                >
                  Open Associated Booking ({q.bookingRequestCode})
                  <ArrowRight className="w-4 h-4" />
                </Link>
              ) : null
            ) : (
              <div className="flex flex-wrap gap-3">
                <button type="submit" disabled={submitting} className="btn-primary">
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  {q.status === "APPROVED_QUOTED"
                    ? "Update Confirmed Quotation"
                    : "Approve & Confirm Quotation"}
                </button>

                {q.status !== "REJECTED" && (
                  <button
                    type="button"
                    onClick={() => setShowReject((v) => !v)}
                    className="btn-secondary !text-red-700 !border-red-200 hover:!bg-red-50"
                  >
                    <XCircle className="w-4 h-4" />
                    Reject Request
                  </button>
                )}
              </div>
            )}
          </form>

          {showReject && (
            <form
              onSubmit={handleReject}
              className="corner-card rounded-md border border-red-200 bg-red-50 p-5 space-y-3"
            >
              <h3 className="text-[15px] font-semibold text-red-900">Reject Quotation Request</h3>
              <textarea
                rows={2}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="input-field bg-white"
                placeholder="Reason for rejecting this quotation request..."
              />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white px-4 py-2 text-[13px] font-semibold cursor-pointer disabled:opacity-60"
                >
                  Confirm Rejection
                </button>
                <button
                  type="button"
                  onClick={() => setShowReject(false)}
                  className="btn-secondary !py-2"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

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
    </div>
  );
}
