"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Loader2,
  Lock,
  MapPin,
  Package,
  Pencil,
  Ruler,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/format";
import { calculateInclusiveRentalDays, getTodayDateString } from "@/lib/rental-dates";
import {
  BASE_HEIGHT_FT,
  BASE_WIDTH_FT,
  MEASUREMENT_UNITS,
  fromMillimetres,
  toMillimetres,
  type MeasurementUnit,
} from "@/lib/measurements";
import { DimensionDisplayPreview } from "@/components/DimensionDisplayPreview";
import { NEW_NOTIFICATION_EVENT } from "@/components/MarkNotificationsReadOnOpen";
import type { QuotationRequestRecord } from "@/lib/quotation-requests-store";

interface BookingConfirmation {
  id: string;
  requestCode: string;
  totalPayable: number;
  deduplicated?: boolean;
}

export function CustomerQuotationDetailClient({
  initialQuotation,
  defaultRentalTerms,
}: {
  initialQuotation: QuotationRequestRecord;
  defaultRentalTerms: string;
}) {
  const [q, setQ] = useState<QuotationRequestRecord>(initialQuotation);
  const [submitting, setSubmitting] = useState(false);
  const [showDecline, setShowDecline] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingConfirmation | null>(null);

  // Edit mode — strictly enabled ONLY while status === "PENDING_ADMIN_REVIEW"
  const [editing, setEditing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editQty, setEditQty] = useState(initialQuotation.quantity);
  const [editStart, setEditStart] = useState(initialQuotation.startDate || "");
  const [editEnd, setEditEnd] = useState(initialQuotation.endDate || "");
  const [editUnit, setEditUnit] = useState<MeasurementUnit>(
    initialQuotation.measurementUnit === "mm" ? "mm" : "ft"
  );
  const [editWidth, setEditWidth] = useState(initialQuotation.requestedWidth ?? BASE_WIDTH_FT);
  const [editHeight, setEditHeight] = useState(initialQuotation.requestedHeight ?? BASE_HEIGHT_FT);
  const [editLocation, setEditLocation] = useState(initialQuotation.eventLocation || "");
  const [editAddress, setEditAddress] = useState(
    initialQuotation.deliveryAddress || initialQuotation.eventLocation || ""
  );
  const [editPincode, setEditPincode] = useState(initialQuotation.pincode || "");
  const [editNotes, setEditNotes] = useState(initialQuotation.customerNotes || "");
  const today = useMemo(() => getTodayDateString("Asia/Kolkata"), []);
  const editRentalDays = useMemo(
    () => calculateInclusiveRentalDays(editStart, editEnd),
    [editStart, editEnd]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    if (sp.get("edit") === "1" && initialQuotation.status === "PENDING_ADMIN_REVIEW") {
      setEditing(true);
    }
  }, [initialQuotation.status]);

  useEffect(() => {
    async function handleNewNotif(e: Event) {
      const detail = (e as CustomEvent<{ portal?: string }>).detail;
      if (detail?.portal !== "customer") return;
      try {
        const res = await fetch(`/api/quotation-requests/${q.id}`, {
          cache: "no-store",
          credentials: "include",
        });
        if (!res.ok) return;
        const data = await res.json();
        if (data.quotation) {
          setQ(data.quotation);
          if (data.quotation.status !== "PENDING_ADMIN_REVIEW") {
            setEditing(false);
          }
        }
      } catch {
        // Ignore transient network errors
      }
    }
    window.addEventListener(NEW_NOTIFICATION_EVENT, handleNewNotif);
    return () => window.removeEventListener(NEW_NOTIFICATION_EVENT, handleNewNotif);
  }, [q.id]);

  const isPurchase = q.requestType === "PURCHASE";
  const isApproved = q.status === "APPROVED_QUOTED";
  const isRejected = q.status === "REJECTED";
  const isPending = q.status === "PENDING_ADMIN_REVIEW";
  const isAccepted = q.customerDecision === "ACCEPTED" || Boolean(q.bookingRequestId);
  const isDeclined = q.customerDecision === "DECLINED";
  const canEdit = isPending && !isAccepted && !q.bookingRequestId;

  function openEditForm() {
    if (!canEdit) return;
    setErrorMsg(null);
    setEditQty(q.quantity);
    setEditStart(q.startDate || "");
    setEditEnd(q.endDate || "");
    setEditUnit(q.measurementUnit === "mm" ? "mm" : "ft");
    setEditWidth(q.requestedWidth ?? BASE_WIDTH_FT);
    setEditHeight(q.requestedHeight ?? BASE_HEIGHT_FT);
    setEditLocation(q.eventLocation || "");
    setEditAddress(q.deliveryAddress || q.eventLocation || "");
    setEditPincode(q.pincode || "");
    setEditNotes(q.customerNotes || "");
    setEditing(true);
  }

  function handleEditUnitChange(nextUnit: MeasurementUnit) {
    if (nextUnit === editUnit) return;
    const wMm = toMillimetres(editWidth || 0, editUnit);
    const hMm = toMillimetres(editHeight || 0, editUnit);
    setEditWidth(fromMillimetres(wMm, nextUnit));
    setEditHeight(fromMillimetres(hMm, nextUnit));
    setEditUnit(nextUnit);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit || savingEdit) return;
    setErrorMsg(null);
    if (!isPurchase && editRentalDays <= 0) {
      setErrorMsg("End date cannot be earlier than the start date.");
      return;
    }
    if (!isPurchase && (editWidth <= 0 || editHeight <= 0)) {
      setErrorMsg("Please enter valid positive width and height dimensions.");
      return;
    }
    if (isPurchase && editAddress.trim().length < 5) {
      setErrorMsg("Please enter a complete delivery address.");
      return;
    }
    if (!isPurchase && editLocation.trim().length < 5) {
      setErrorMsg("Please enter a complete address / event location.");
      return;
    }
    if (!/^\d{6}$/.test(editPincode.trim())) {
      setErrorMsg("Please enter a valid 6-digit pincode.");
      return;
    }
    setSavingEdit(true);
    try {
      const payload = isPurchase
        ? {
            quantity: Math.max(1, Math.round(editQty)),
            deliveryAddress: editAddress.trim(),
            pincode: editPincode.trim(),
            customerNotes: editNotes.trim(),
          }
        : {
            quantity: Math.max(1, Math.round(editQty)),
            startDate: editStart,
            endDate: editEnd,
            width: editWidth,
            height: editHeight,
            measurementUnit: editUnit,
            eventLocation: editLocation.trim(),
            pincode: editPincode.trim(),
            customerNotes: editNotes.trim(),
          };
      const res = await fetch(`/api/quotation-requests/${q.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Could not update quotation request.";
        setErrorMsg(msg);
        toast.error(msg);
        if (res.status === 409) {
          setEditing(false);
          const fresh = await fetch(`/api/quotation-requests/${q.id}`, { cache: "no-store" })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null);
          if (fresh?.quotation) setQ(fresh.quotation);
        }
        return;
      }
      if (data.quotation) setQ(data.quotation);
      setEditing(false);
      toast.success("Quotation request updated and sent to the administrator.");
    } catch {
      const msg = "Network error while saving changes. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSavingEdit(false);
    }
  }

  const taxRate = q.taxRatePercent ?? 18;
  const displayUnitPrice = isApproved
    ? isPurchase
      ? q.confirmedUnitPrice ?? q.requestedUnitPrice
      : q.confirmedDailyRate ?? q.dailyRatePerStandardUnit ?? 0
    : isPurchase
    ? q.requestedUnitPrice
    : q.dailyRatePerStandardUnit ?? 0;

  const displaySubtotal = isApproved
    ? q.confirmedSubtotal ?? q.estimatedSubtotal
    : q.estimatedSubtotal;
  const displayDiscount = isApproved ? Math.max(0, q.confirmedDiscountAmount ?? 0) : 0;
  const displayTaxable = Math.max(0, displaySubtotal - displayDiscount);
  const displayTax = isApproved
    ? q.confirmedTaxAmount ?? q.estimatedTaxAmount
    : q.estimatedTaxAmount;
  const displayDeposit = isPurchase
    ? 0
    : isApproved
    ? q.confirmedSecurityDeposit ?? 0
    : null;
  const displayTotal = isApproved
    ? q.confirmedTotal ?? q.estimatedTotal
    : q.estimatedTotal;

  async function handleAccept() {
    if (submitting || isAccepted) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/quotation-requests/${q.id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ decision: "ACCEPT" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Could not create booking from this quotation.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }

      if (data.quotation) setQ(data.quotation);
      const booking = data.booking;
      setConfirmation({
        id: booking?.id || data.quotation?.bookingRequestId || "",
        requestCode: booking?.requestCode || data.quotation?.bookingRequestCode || "",
        totalPayable: displayTotal,
        deduplicated: Boolean(data.deduplicated),
      });
      toast.success(
        data.deduplicated
          ? `Booking ${booking?.requestCode} already exists for this quotation.`
          : `Booking ${booking?.requestCode} created successfully!`
      );
    } catch {
      const msg = "Network error while creating booking. Please try again.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecline(e: React.FormEvent) {
    e.preventDefault();
    if (submitting || isAccepted) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/quotation-requests/${q.id}/respond`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ decision: "DECLINE", reason: declineReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Could not decline this quotation.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      if (data.quotation) setQ(data.quotation);
      setShowDecline(false);
      toast.success("Quotation declined. The administrator has been notified.");
    } catch {
      const msg = "Network error while declining quotation.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  const statusBadge = isRejected
    ? { label: "Rejected by Admin", cls: "bg-red-50 text-red-800 border-red-200" }
    : isAccepted
    ? { label: "Accepted — Booking Created", cls: "bg-emerald-100 text-emerald-900 border-emerald-300" }
    : isDeclined
    ? { label: "Declined by You", cls: "bg-neutral-100 text-neutral-800 border-neutral-300" }
    : isApproved
    ? { label: "Approved — Ready to Book", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" }
    : { label: "Pending Admin Review", cls: "bg-amber-50 text-amber-800 border-amber-200" };

  return (
    <div className="max-w-[1080px] mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Link
            href="/my-quotations"
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#136c45] hover:text-[#0b2e22] no-underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to My Quotations
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] sm:text-[32px] font-semibold text-[#0b2e22]">
              Quotation <span className="font-mono">{q.requestCode}</span>
            </h1>
            <span
              className={`inline-flex px-3 py-1 rounded-full text-[12px] font-semibold border ${statusBadge.cls}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <p className="text-[13.5px] text-[#3d594c]">
            {isPurchase ? "Purchase Quotation" : "Rental Quotation"} · Submitted{" "}
            {formatDateTime(q.createdAt)}
            {q.reviewedAt ? ` · Reviewed ${formatDateTime(q.reviewedAt)}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canEdit && !editing && (
            <button
              type="button"
              onClick={openEditForm}
              className="btn-secondary !py-2 !px-4 cursor-pointer"
            >
              <Pencil className="w-4 h-4" />
              Edit Request
            </button>
          )}
          {!canEdit && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-[#f2f7f4] px-3 py-1.5 text-[12px] font-medium text-[#3d594c]">
              <Lock className="w-3.5 h-3.5 text-[#136c45]" />
              {isApproved ? "Approved — Editing Locked" : "Processed — Editing Locked"}
            </span>
          )}
        </div>
      </div>

      {/* Booking Confirmation Banner (after customer accepts) */}
      {(confirmation || (isAccepted && q.bookingRequestId)) && (
        <div
          role="status"
          className="rounded-lg border-2 border-emerald-400 bg-emerald-50 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <p className="text-[12px] uppercase tracking-[0.1em] font-bold text-emerald-900">
                {confirmation?.deduplicated ? "Booking Already Created" : "Booking Confirmed from Quotation"}
              </p>
              <h2 className="text-[19px] font-semibold text-[#0b2e22]">
                Booking Request{" "}
                <span className="font-mono">
                  {confirmation?.requestCode || q.bookingRequestCode}
                </span>
              </h2>
              <p className="text-[13.5px] text-emerald-950/90">
                All approved quotation details, pricing, GST
                {isPurchase ? "" : ", rental dates, dimensions, and deposit"} have been carried
                forward to your booking. Proceed to payment to finalize confirmation.
              </p>
            </div>
          </div>
          <Link
            href={`/my-bookings/${confirmation?.id || q.bookingRequestId}`}
            className="btn-primary shrink-0 no-underline"
          >
            Open Booking &amp; Payment
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      )}

      {/* Rejected Banner */}
      {isRejected && (
        <div className="rounded-lg border border-red-300 bg-red-50 p-5 flex items-start gap-3.5">
          <XCircle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-[12px] uppercase tracking-[0.08em] font-bold text-red-900">
              Quotation Request Rejected
            </p>
            <p className="text-[14px] text-red-950">
              <strong>Admin&apos;s Reason:</strong>{" "}
              {q.adminRemarks || "No rejection reason was provided."}
            </p>
            {q.reviewedAt && (
              <p className="text-[12px] text-red-800/80">
                Reviewed on {formatDateTime(q.reviewedAt)}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Pending Banner */}
      {isPending && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-5 flex items-start gap-3.5">
          <Clock className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-[12px] uppercase tracking-[0.08em] font-bold text-amber-900">
              Awaiting Administrator Review
            </p>
            <p className="text-[13.5px] text-amber-950">
              Your request is waiting for administrator review. Once the administrator accepts your
              request and confirms the final quotation{isPurchase ? "" : " and security deposit"},
              you will receive a notification and can view the full quotation and proceed to
              booking from this page.
            </p>
          </div>
        </div>
      )}

      {/* Declined Banner */}
      {isDeclined && (
        <div className="rounded-lg border border-neutral-300 bg-neutral-100 p-5 flex items-start gap-3.5">
          <AlertCircle className="w-5 h-5 text-neutral-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="text-[12px] uppercase tracking-[0.08em] font-bold text-neutral-800">
              Quotation Declined
            </p>
            <p className="text-[13.5px] text-neutral-800">
              You declined this quotation
              {q.customerDecisionAt ? ` on ${formatDateTime(q.customerDecisionAt)}` : ""}.
              {q.customerDeclineReason ? ` Reason: ${q.customerDeclineReason}` : ""}
            </p>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-md border border-red-300 bg-red-50 p-4 text-[13.5px] text-red-900 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: Product, Customer & Schedule Details */}
        <div className="lg:col-span-6 space-y-5">
          <div className="corner-card rounded-md bg-white overflow-hidden">
            <div className="p-5 flex flex-col sm:flex-row gap-4 border-b border-black/[0.08]">
              <img
                src={q.productImageUrl || "/images/product-1.jpg"}
                alt={q.productName}
                className="w-full sm:w-32 h-24 object-cover rounded border border-black/10 shrink-0"
              />
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider font-semibold">
                  <span
                    className={`px-2 py-0.5 rounded-full border ${
                      isPurchase
                        ? "bg-[#0b2e22] text-white border-[#0b2e22]"
                        : "bg-emerald-50 text-emerald-800 border-emerald-200"
                    }`}
                  >
                    {isPurchase ? "Purchase" : "Rental"}
                  </span>
                  <span className="font-mono text-[#5b7669]">{q.productSku}</span>
                </div>
                <h2 className="text-[19px] font-semibold text-[#0b2e22]">{q.productName}</h2>
                <p className="text-[13px] text-[#3d594c] inline-flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-[#136c45]" />
                  Quantity: <strong className="text-[#0b2e22]">{q.quantity}</strong>
                </p>
              </div>
            </div>

            {!isPurchase && (
              <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-[13px] border-b border-black/[0.08] bg-[#f8fbf9]">
                <div className="flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 text-[#136c45] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#5b7669] font-semibold">
                      Rental Period
                    </p>
                    <p className="font-semibold text-[#0b2e22] mt-0.5">
                      {formatDate(q.startDate)} → {formatDate(q.endDate)}
                    </p>
                    <p className="text-[12px] text-[#3d594c]">{q.rentalDays ?? 1} day(s)</p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Ruler className="w-4 h-4 text-[#136c45] shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-[#5b7669] font-semibold">
                      Dimensions
                    </p>
                    <p className="font-semibold text-[#0b2e22] mt-0.5">
                      {q.requestedWidth} × {q.requestedHeight} {q.measurementUnit || "ft"}
                    </p>
                    <p className="text-[12px] text-[#3d594c]">
                      {(q.standardUnitsCount ?? 1) === 1
                        ? "Standard product size"
                        : `Standard unit: ${q.standardWidthFt ?? 1.05} × ${q.standardHeightFt ?? 0.54} ft (${q.standardUnitsCount ?? 1} unit(s))`}
                    </p>
                  </div>
                </div>
                {q.eventLocation && (
                  <div className="sm:col-span-2 flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-[#136c45] shrink-0 mt-0.5" />
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-[#5b7669] font-semibold">
                        Event / Use Location
                      </p>
                      <p className="font-medium text-[#0b2e22] mt-0.5">{q.eventLocation}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="p-5 space-y-2.5 text-[13.5px]">
              <h3 className="text-[14px] font-semibold text-[#0b2e22]">Customer Information</h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
                <div>
                  <dt className="text-[#5b7669]">Name</dt>
                  <dd className="font-medium text-[#0b2e22]">{q.customerName}</dd>
                </div>
                <div>
                  <dt className="text-[#5b7669]">Email</dt>
                  <dd className="font-medium text-[#0b2e22] break-all">{q.customerEmail}</dd>
                </div>
                <div>
                  <dt className="text-[#5b7669]">Phone</dt>
                  <dd className="font-medium text-[#0b2e22]">{q.customerPhone || "—"}</dd>
                </div>
                {q.companyName && (
                  <div>
                    <dt className="text-[#5b7669]">Company</dt>
                    <dd className="font-medium text-[#0b2e22]">{q.companyName}</dd>
                  </div>
                )}
                {(q.deliveryAddress || q.eventLocation) && (
                  <div className="sm:col-span-2">
                    <dt className="text-[#5b7669]">Address</dt>
                    <dd className="font-medium text-[#0b2e22]">
                      {q.deliveryAddress || q.eventLocation}
                    </dd>
                  </div>
                )}
                {q.pincode && (
                  <div>
                    <dt className="text-[#5b7669]">Pincode</dt>
                    <dd className="font-mono font-semibold text-[#0b2e22]">{q.pincode}</dd>
                  </div>
                )}
              </dl>
              {q.customerNotes && (
                <div className="pt-2 border-t border-black/[0.06] text-[13px]">
                  <span className="text-[#5b7669] font-medium">Your Notes: </span>
                  <span className="text-[#0b2e22]">{q.customerNotes}</span>
                </div>
              )}
            </div>
          </div>

          {/* Applicable Terms */}
          <div className="corner-card rounded-md bg-white p-5 space-y-2.5 text-[13px] text-[#3d594c]">
            <h3 className="text-[14px] font-semibold text-[#0b2e22] inline-flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-[#136c45]" />
              Applicable Terms &amp; Remarks
            </h3>
            {isApproved && q.adminRemarks && (
              <div className="rounded-md bg-emerald-50 border border-emerald-200 p-3 text-emerald-950">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-emerald-800 mb-0.5">
                  Admin Remarks
                </p>
                <p>{q.adminRemarks}</p>
              </div>
            )}
            <p className="leading-relaxed whitespace-pre-line">
              {isPurchase
                ? "Purchase quotations do not include a security deposit. Final booking confirmation occurs after payment is verified by the administrator."
                : defaultRentalTerms}
            </p>
          </div>
        </div>

        {/* RIGHT: Pricing Breakdown & Proceed to Booking CTA */}
        <div className="lg:col-span-6 space-y-5">
          {isApproved ? (
          <div className="corner-card rounded-md bg-white p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[18px] font-semibold text-[#0b2e22]">
                Admin-Approved Quotation Pricing
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                <ShieldCheck className="w-3.5 h-3.5" />
                Confirmed
              </span>
            </div>

            <dl className="divide-y divide-black/[0.06] text-[14px]">
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#3d594c]">
                  {isPurchase ? "Confirmed Unit Price" : "Daily Rate / Standard Unit"}
                </dt>
                <dd className="font-semibold text-[#0b2e22]">
                  {formatCurrency(displayUnitPrice)}
                </dd>
              </div>
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#3d594c]">Quantity</dt>
                <dd className="font-semibold text-[#0b2e22]">{q.quantity}</dd>
              </div>
              {!isPurchase && (
                <>
                  {(q.standardUnitsCount ?? 1) !== 1 && (
                    <div className="py-2.5 flex justify-between gap-4">
                      <dt className="text-[#3d594c]">Standard Units</dt>
                      <dd className="font-semibold text-[#0b2e22]">{q.standardUnitsCount ?? 1}</dd>
                    </div>
                  )}
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#3d594c]">Rental Days</dt>
                    <dd className="font-semibold text-[#0b2e22]">{q.rentalDays ?? 1} day(s)</dd>
                  </div>
                </>
              )}
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#3d594c]">Subtotal</dt>
                <dd className="font-semibold text-[#0b2e22]">
                  {formatCurrency(displaySubtotal)}
                </dd>
              </div>
              {displayDiscount > 0 && (
                <>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-emerald-800 font-medium">
                      Discount
                      {q.confirmedDiscountType === "PERCENT" && q.confirmedDiscountValue
                        ? ` (${q.confirmedDiscountValue}%)`
                        : ""}
                    </dt>
                    <dd className="font-semibold text-emerald-700">
                      − {formatCurrency(displayDiscount)}
                    </dd>
                  </div>
                  <div className="py-2.5 flex justify-between gap-4">
                    <dt className="text-[#3d594c]">Taxable Amount</dt>
                    <dd className="font-semibold text-[#0b2e22]">
                      {formatCurrency(displayTaxable)}
                    </dd>
                  </div>
                </>
              )}
              <div className="py-2.5 flex justify-between gap-4">
                <dt className="text-[#3d594c]">GST ({taxRate}%)</dt>
                <dd className="font-semibold text-[#0b2e22]">{formatCurrency(displayTax)}</dd>
              </div>
              {!isPurchase && (
                <div className="py-2.5 flex justify-between gap-4">
                  <dt className="text-[#3d594c]">Security Deposit (Refundable)</dt>
                  <dd className="font-semibold text-[#0b2e22]">
                    {displayDeposit !== null
                      ? formatCurrency(displayDeposit)
                      : "To be confirmed by admin"}
                  </dd>
                </div>
              )}
              <div className="pt-3.5 flex justify-between gap-4 text-[18px] font-bold text-[#0b2e22]">
                <dt>
                  {isPurchase
                    ? "Final Purchase Payable"
                    : "Final Rental Total (incl. Deposit)"}
                </dt>
                <dd className="text-[#0e7a4d]">{formatCurrency(displayTotal)}</dd>
              </div>
            </dl>

            {isPurchase && (
              <p className="text-[12px] text-[#3d594c] bg-[#f2f7f4] border border-black/[0.06] rounded px-3 py-2">
                No security deposit applies to purchase quotations.
              </p>
            )}

            {/* Action Area for Approved Quotations */}
            {isApproved && !isAccepted && !isDeclined && (
              <div className="pt-3 space-y-3 border-t border-black/10">
                <button
                  type="button"
                  onClick={handleAccept}
                  disabled={submitting}
                  className="btn-primary w-full justify-center !py-3 !text-[15px]"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Creating Booking Request...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Accept Quotation &amp; Proceed to Booking
                    </>
                  )}
                </button>
                <p className="text-[12px] text-[#4c695b] text-center">
                  Creates your booking immediately with all approved pricing and details—no need to
                  re-enter information or submit another quotation.
                </p>

                <button
                  type="button"
                  onClick={() => setShowDecline((v) => !v)}
                  disabled={submitting}
                  className="btn-secondary w-full justify-center !py-2.5 !text-[13.5px] !text-red-700 !border-red-200 hover:!bg-red-50"
                >
                  <XCircle className="w-4 h-4" />
                  Decline Quotation
                </button>

                {showDecline && (
                  <form
                    onSubmit={handleDecline}
                    className="rounded-md border border-red-200 bg-red-50 p-4 space-y-3"
                  >
                    <label
                      htmlFor="decline-reason"
                      className="block text-[12.5px] font-semibold text-red-900"
                    >
                      Optional reason for declining
                    </label>
                    <textarea
                      id="decline-reason"
                      rows={2}
                      value={declineReason}
                      onChange={(e) => setDeclineReason(e.target.value)}
                      className="input-field bg-white"
                      placeholder="e.g., Dates changed or budget revised..."
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center gap-1.5 rounded-md bg-red-700 hover:bg-red-800 text-white px-4 py-2 text-[13px] font-semibold cursor-pointer disabled:opacity-60"
                      >
                        Confirm Decline
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowDecline(false)}
                        className="btn-secondary !py-2"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {isAccepted && q.bookingRequestId && (
              <div className="pt-3 border-t border-black/10">
                <Link
                  href={`/my-bookings/${q.bookingRequestId}`}
                  className="btn-primary w-full justify-center !py-3 no-underline"
                >
                  View Linked Booking ({q.bookingRequestCode})
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            )}

          </div>
          ) : editing && canEdit ? (
            <form
              onSubmit={handleSaveEdit}
              className="corner-card rounded-md bg-white overflow-hidden"
            >
              <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Pencil className="w-4 h-4 text-amber-700" />
                  <h2 className="text-[16px] font-semibold text-[#0b2e22]">
                    Edit Quotation Request
                  </h2>
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-white border border-amber-300 text-amber-800">
                  Editable Until Approved
                </span>
              </div>

              {!isPurchase && (
                <DimensionDisplayPreview
                  width={editWidth}
                  height={editHeight}
                  unit={editUnit}
                  quantity={editQty}
                  productName={q.productName}
                />
              )}

              <div className="p-6 space-y-4">
                {!isPurchase && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="eq-start" className="block text-[11.5px] font-semibold mb-1">
                          Start Date *
                        </label>
                        <input
                          id="eq-start"
                          type="date"
                          required
                          min={today}
                          value={editStart}
                          onChange={(e) => {
                            const next = e.target.value;
                            setEditStart(next);
                            if (next && editEnd && editEnd < next) setEditEnd(next);
                          }}
                          className="input-field"
                        />
                      </div>
                      <div>
                        <label htmlFor="eq-end" className="block text-[11.5px] font-semibold mb-1">
                          End Date *
                        </label>
                        <input
                          id="eq-end"
                          type="date"
                          required
                          min={editStart || today}
                          value={editEnd}
                          onChange={(e) => {
                            const next = e.target.value;
                            if (next && editStart && next < editStart) {
                              setEditEnd(editStart);
                              toast.info("End date cannot be earlier than the start date.");
                            } else {
                              setEditEnd(next);
                            }
                          }}
                          className="input-field"
                        />
                      </div>
                    </div>

                    <div className="rounded-md border border-emerald-200 bg-[#f2f7f4] px-3.5 py-2 text-[12.5px] text-[#1d3c30]">
                      Rental Duration:{" "}
                      <strong>
                        {editRentalDays > 0
                          ? `${editRentalDays} ${editRentalDays === 1 ? "day" : "days"}`
                          : "Invalid dates"}
                      </strong>{" "}
                      <span className="text-[#4c695b]">(inclusive)</span>
                    </div>

                    <div className="rounded-md border border-black/10 bg-[#f8fbf9] p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[12.5px] font-semibold text-[#0b2e22] inline-flex items-center gap-1.5">
                          <Ruler className="w-3.5 h-3.5 text-[#136c45]" />
                          Dimensions
                        </span>
                        <div className="inline-flex rounded-full border border-black/15 bg-white p-0.5">
                          {MEASUREMENT_UNITS.map((u) => (
                            <button
                              key={u.value}
                              type="button"
                              onClick={() => handleEditUnitChange(u.value)}
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer ${
                                editUnit === u.value
                                  ? "bg-[#07291d] text-[#a0cb3a]"
                                  : "text-[#3d594c]"
                              }`}
                            >
                              {u.label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="eq-width" className="block text-[11.5px] font-semibold mb-1">
                            Width ({editUnit}) *
                          </label>
                          <input
                            id="eq-width"
                            type="number"
                            required
                            min={editUnit === "ft" ? 0.01 : 1}
                            step="any"
                            value={editWidth || ""}
                            onChange={(e) => setEditWidth(Math.max(0, Number(e.target.value) || 0))}
                            className="input-field bg-white"
                          />
                        </div>
                        <div>
                          <label htmlFor="eq-height" className="block text-[11.5px] font-semibold mb-1">
                            Height ({editUnit}) *
                          </label>
                          <input
                            id="eq-height"
                            type="number"
                            required
                            min={editUnit === "ft" ? 0.01 : 1}
                            step="any"
                            value={editHeight || ""}
                            onChange={(e) => setEditHeight(Math.max(0, Number(e.target.value) || 0))}
                            className="input-field bg-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label htmlFor="eq-loc" className="block text-[11.5px] font-semibold mb-1">
                          Address / Event Location *
                        </label>
                        <input
                          id="eq-loc"
                          type="text"
                          required
                          value={editLocation}
                          onChange={(e) => setEditLocation(e.target.value)}
                          className="input-field"
                          placeholder="Street address / venue / city"
                        />
                      </div>
                      <div>
                        <label htmlFor="eq-pin-rent" className="block text-[11.5px] font-semibold mb-1">
                          Pincode *
                        </label>
                        <input
                          id="eq-pin-rent"
                          type="text"
                          required
                          inputMode="numeric"
                          pattern="\d{6}"
                          maxLength={6}
                          title="Please enter a valid 6-digit pincode"
                          value={editPincode}
                          onChange={(e) => setEditPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          className="input-field"
                          placeholder="6-digit pincode"
                        />
                      </div>
                    </div>
                  </>
                )}

                {isPurchase && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2">
                      <label htmlFor="eq-addr" className="block text-[11.5px] font-semibold mb-1">
                        Delivery Address *
                      </label>
                      <input
                        id="eq-addr"
                        type="text"
                        required
                        value={editAddress}
                        onChange={(e) => setEditAddress(e.target.value)}
                        className="input-field"
                        placeholder="Street address / building / city / state"
                      />
                    </div>
                    <div>
                      <label htmlFor="eq-pin-buy" className="block text-[11.5px] font-semibold mb-1">
                        Pincode *
                      </label>
                      <input
                        id="eq-pin-buy"
                        type="text"
                        required
                        inputMode="numeric"
                        pattern="\d{6}"
                        maxLength={6}
                        title="Please enter a valid 6-digit pincode"
                        value={editPincode}
                        onChange={(e) => setEditPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        className="input-field"
                        placeholder="6-digit pincode"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="eq-qty" className="block text-[11.5px] font-semibold mb-1">
                    Quantity *
                  </label>
                  <input
                    id="eq-qty"
                    type="number"
                    required
                    min={1}
                    max={1000}
                    step={1}
                    value={editQty || ""}
                    onChange={(e) =>
                      setEditQty(Math.max(1, Math.min(1000, Math.round(Number(e.target.value) || 1))))
                    }
                    className="input-field"
                  />
                </div>

                <div>
                  <label htmlFor="eq-notes" className="block text-[11.5px] font-semibold mb-1">
                    Notes / Requirements
                  </label>
                  <textarea
                    id="eq-notes"
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    className="input-field"
                    placeholder="Optional setup instructions or notes..."
                  />
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <button
                    type="submit"
                    disabled={savingEdit}
                    className="btn-primary !py-2.5 cursor-pointer disabled:opacity-60"
                  >
                    {savingEdit ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Saving Changes...
                      </>
                    ) : (
                      "Save Changes"
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditing(false)}
                    disabled={savingEdit}
                    className="btn-secondary !py-2.5 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="corner-card rounded-md bg-white p-6 space-y-4">
              <div className="flex items-start gap-3">
                <div
                  className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${
                    isRejected
                      ? "bg-red-100 text-red-700"
                      : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {isRejected ? <XCircle className="w-6 h-6" /> : <Clock className="w-6 h-6" />}
                </div>
                <div className="space-y-1">
                  <h2 className="text-[18px] font-semibold text-[#0b2e22]">
                    {isRejected ? "Quotation Request Closed" : "Quotation Not Yet Issued"}
                  </h2>
                  <p className="text-[13.5px] text-[#3d594c] leading-relaxed">
                    {isRejected
                      ? "This quotation request was rejected by the administrator. Review the rejection reason above or submit a new request if needed."
                      : `Final pricing, GST${
                          isPurchase ? "" : ", and security deposit"
                        } will be issued here once the administrator accepts your quotation request. You can still edit your request details before admin approval.`}
                  </p>
                </div>
              </div>
              <div className="pt-2 border-t border-black/10 flex flex-wrap gap-3">
                {canEdit && (
                  <button
                    type="button"
                    onClick={openEditForm}
                    className="btn-primary cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                    Edit Request
                  </button>
                )}
                <Link href="/products" className="btn-secondary no-underline">
                  Browse Products
                </Link>
                <Link href="/my-quotations" className="btn-secondary no-underline">
                  All My Quotations
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
