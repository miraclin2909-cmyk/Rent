"use client";

import { useEffect, useMemo, useState } from "react";
import { differenceInCalendarDays } from "date-fns";
import { Calendar, FileText, Loader2, ShoppingBag, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/components/AuthProvider";
import { DocumentDownloadButton } from "@/components/DocumentDownloadButton";
import { formatCurrency } from "@/lib/format";
import { computeQuotationEstimate } from "@/lib/quotation-calc";
import {
  BASE_AMOUNT_INR,
  appendMeasurementParams,
  computeMeasurementPricing,
  type CustomMeasurementsInput,
} from "@/lib/measurements";

export interface BookableProduct {
  id: string;
  sku: string;
  name: string;
  buyPrice: number | null;
  rentPrice: number | null;
  rentalBasis: "DAILY" | "WEEKLY" | "MONTHLY";
  minRentalQty: number;
  maxRentalQty: number;
  securityDeposit: number | null;
  prepBufferDays: number;
  images: Array<{ url: string; altText?: string }>;
  inventory?: { availableQuantity: number } | null;
}

interface BookingFormModalProps {
  open: boolean;
  mode: "BUY" | "RENT";
  product: BookableProduct;
  initialStartDate?: string;
  initialEndDate?: string;
  initialQuantity?: number;
  taxRatePercent?: number;
  customMeasurements?: CustomMeasurementsInput | null;
  onClose: () => void;
  onSuccess: (requestCode: string, message: string, bookingId: string) => void;
}

export function BookingFormModal({
  open,
  mode,
  product,
  initialStartDate,
  initialEndDate,
  initialQuantity,
  taxRatePercent = 18,
  customMeasurements = null,
  onClose,
  onSuccess,
}: BookingFormModalProps) {
  const measurementPricing = useMemo(
    () => (mode === "RENT" ? computeMeasurementPricing(customMeasurements) : null),
    [mode, customMeasurements]
  );
  const isCustomSize = Boolean(mode === "RENT" && measurementPricing);
  const { user, refresh } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const [checkingAvail, setCheckingAvail] = useState(false);
  const [availResult, setAvailResult] = useState<{
    available: boolean;
    availableForWindow: number;
    bufferDays: number;
  } | null>(null);

  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const [form, setForm] = useState({
    quantity: initialQuantity && initialQuantity >= 1 ? initialQuantity : 1,
    startDate: initialStartDate || "",
    endDate: initialEndDate || "",
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    eventLocation: "",
    deliveryAddress: "",
    city: "",
    state: "",
    postalCode: "",
    notes: "",
  });

  useEffect(() => {
    if (open) {
      setForm((prev) => ({
        ...prev,
        quantity: initialQuantity && initialQuantity >= 1 ? initialQuantity : prev.quantity,
        startDate: initialStartDate || prev.startDate,
        endDate: initialEndDate || prev.endDate,
        customerName: prev.customerName || user?.fullName || "",
        customerEmail: prev.customerEmail || user?.email || "",
        customerPhone: prev.customerPhone || user?.phone || "",
      }));
    }
  }, [open, user, initialStartDate, initialEndDate, initialQuantity]);

  const todayStr = new Date().toISOString().split("T")[0];

  const durationDays = useMemo(() => {
    if (mode !== "RENT" || !form.startDate || !form.endDate) return 0;
    const s = new Date(form.startDate);
    const e = new Date(form.endDate);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
    return differenceInCalendarDays(e, s) + 1;
  }, [mode, form.startDate, form.endDate]);

  useEffect(() => {
    if (mode !== "RENT" || !open || !form.startDate || !form.endDate || durationDays <= 0) {
      setAvailResult(null);
      return;
    }
    const timer = setTimeout(async () => {
      setCheckingAvail(true);
      try {
        const res = await fetch(`/api/products/${product.id}/check-availability`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            startDate: form.startDate,
            endDate: form.endDate,
            quantity: form.quantity,
          }),
        });
        if (res.ok) {
          setAvailResult(await res.json());
        }
      } finally {
        setCheckingAvail(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [mode, open, product.id, form.startDate, form.endDate, form.quantity, durationDays]);

  if (!open) return null;

  const primaryImage = product.images[0]?.url || "/images/product-1.jpg";
  const maxStock = product.inventory?.availableQuantity ?? 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.quantity < 1) {
      toast.error("Quantity must be greater than zero.");
      return;
    }
    if (mode === "BUY" && form.quantity > maxStock) {
      toast.error(`Only ${maxStock} unit(s) currently available.`);
      return;
    }
    if (mode === "RENT") {
      if (!form.startDate || !form.endDate) {
        toast.error("Please select rental start and end dates.");
        return;
      }
      if (form.startDate < todayStr) {
        toast.error("Start date cannot be in the past.");
        return;
      }
      if (durationDays <= 0) {
        toast.error("End date must be after start date.");
        return;
      }
      if (availResult && !availResult.available) {
        toast.error(
          `Only ${availResult.availableForWindow} unit(s) available for the selected dates.`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          bookingType: mode,
          productId: product.id,
          idempotencyKey,
          ...form,
          quantity: Number(form.quantity),
          ...(mode === "RENT" &&
          customMeasurements &&
          customMeasurements.width > 0 &&
          customMeasurements.height > 0
            ? {
                useCustomMeasurements: true,
                mWid: customMeasurements.width,
                mHgt: customMeasurements.height,
                mUnit: customMeasurements.unit,
              }
            : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to submit request. Please review all fields.");
        return;
      }
      await refresh();
      onSuccess(data.booking.requestCode, data.message, data.booking.id);
    } catch {
      toast.error("Network error while submitting request.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="corner-card w-full max-w-2xl rounded-md my-8 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-[#f2f7f4] border-b border-black/10">
          <div className="flex items-center gap-2.5">
            {mode === "BUY" ? (
              <ShoppingBag className="w-4 h-4 text-[#0b2e22]" />
            ) : (
              <Calendar className="w-4 h-4 text-[#136c45]" />
            )}
            <h3 className="text-[18px] font-semibold">
              {mode === "BUY" ? "Purchase Request" : "Rental Booking Request"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full inline-flex items-center justify-center bg-white border border-black/10 hover:border-black/30 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Product strip */}
        <div className="px-6 py-4 border-b border-black/[0.08] flex items-center gap-4 bg-white">
          <img
            src={primaryImage}
            alt={product.name}
            className="w-20 h-16 object-cover rounded border border-black/10 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-mono text-[#5b7669]">{product.sku}</p>
            <p className="text-[15px] font-semibold text-[#0b2e22] truncate">{product.name}</p>
            <p className="text-[13px] text-[#3d594c]">
              {mode === "BUY"
                ? `Price: ${formatCurrency(product.buyPrice)} · Available Stock: ${maxStock}`
                : `Rate: ${formatCurrency(
                    measurementPricing ? measurementPricing.unitPrice : BASE_AMOUNT_INR
                  )} ${
                    measurementPricing && !measurementPricing.isBaseStandard
                      ? "per unit"
                      : "per standard unit"
                  } / ${product.rentalBasis.toLowerCase()} · Prep buffer: ${product.prepBufferDays}d`}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5 max-h-[70vh] overflow-y-auto bg-white">
          {/* Quantity & Rental dates */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                {mode === "BUY" ? "Purchase Quantity *" : "Rental Quantity *"}
              </label>
              <input
                type="number"
                min={mode === "RENT" ? product.minRentalQty : 1}
                max={mode === "BUY" ? Math.max(1, maxStock) : product.maxRentalQty}
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
                className="input-field"
              />
            </div>

            {mode === "RENT" && (
              <>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                    Rental Start Date *
                  </label>
                  <input
                    type="date"
                    min={todayStr}
                    required
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                    Rental End Date *
                  </label>
                  <input
                    type="date"
                    min={form.startDate || todayStr}
                    required
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                    className="input-field"
                  />
                </div>
              </>
            )}
          </div>

          {mode === "RENT" && (durationDays > 0 || checkingAvail) && (
            <div
              className={`px-4 py-3 rounded-md border text-[13px] flex items-center justify-between ${
                checkingAvail
                  ? "bg-neutral-50 border-black/10 text-[#3d594c]"
                  : availResult?.available
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              <span>
                Duration: <strong>{durationDays} day{durationDays === 1 ? "" : "s"}</strong>
                {product.securityDeposit
                  ? ` · Est. Deposit: ${formatCurrency(product.securityDeposit * form.quantity)}`
                  : ""}
              </span>
              <span className="font-medium">
                {checkingAvail
                  ? "Checking fleet..."
                  : availResult
                  ? availResult.available
                    ? `${availResult.availableForWindow} available`
                    : `Conflict — only ${availResult.availableForWindow} available`
                  : ""}
              </span>
            </div>
          )}

          {/* Customer Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Customer Name *
              </label>
              <input
                type="text"
                required
                value={form.customerName}
                onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                className="input-field"
                placeholder="Full name"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Email Address *
              </label>
              <input
                type="email"
                required
                value={form.customerEmail}
                onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
                className="input-field"
                placeholder="you@organization.com"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Phone Number *
              </label>
              <input
                type="tel"
                required
                value={form.customerPhone}
                onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                className="input-field"
                placeholder="+91 ..."
              />
            </div>
          </div>

          {mode === "RENT" && (
            <div>
              <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Event / Use Location *
              </label>
              <input
                type="text"
                required
                value={form.eventLocation}
                onChange={(e) => setForm({ ...form, eventLocation: e.target.value })}
                className="input-field"
                placeholder="Facility, venue, or site name"
              />
            </div>
          )}

          <div>
            <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
              Delivery Address *
            </label>
            <input
              type="text"
              required
              value={form.deliveryAddress}
              onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })}
              className="input-field"
              placeholder="Street address / building / unit"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">City *</label>
              <input
                type="text"
                required
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">State *</label>
              <input
                type="text"
                required
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
                Pincode *
              </label>
              <input
                type="text"
                required
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                title="Please enter a valid 6-digit pincode"
                placeholder="6-digit pincode"
                value={form.postalCode}
                onChange={(e) =>
                  setForm({
                    ...form,
                    postalCode: e.target.value.replace(/\D/g, "").slice(0, 6),
                  })
                }
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[#1d3c30] mb-1">
              {mode === "BUY" ? "Additional Notes" : "Additional Requirements"}
            </label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className="input-field"
              placeholder="Optional delivery or technical notes..."
            />
          </div>

          {(() => {
            const baseUnit = mode === "BUY" ? product.buyPrice : BASE_AMOUNT_INR;
            const adjUnit =
              mode === "RENT" && measurementPricing ? measurementPricing.unitPrice : baseUnit;
            const adjDeposit = mode === "RENT" ? product.securityDeposit ?? 0 : 0;
            const modalQuote = computeQuotationEstimate(
              [
                {
                  mode,
                  sku: product.sku,
                  name: product.name,
                  quantity: Math.max(1, Number(form.quantity) || 1),
                  unitPrice: adjUnit,
                  rentalBasis: product.rentalBasis,
                  durationDays: mode === "RENT" ? Math.max(1, durationDays || 1) : 1,
                  startDate: mode === "RENT" ? form.startDate : undefined,
                  endDate: mode === "RENT" ? form.endDate : undefined,
                  securityDeposit: mode === "RENT" ? adjDeposit : 0,
                },
              ],
              taxRatePercent
            );
            const qParams = new URLSearchParams({
              productId: product.id,
              mode,
              qty: String(Math.max(1, Number(form.quantity) || 1)),
            });
            if (mode === "RENT" && form.startDate && form.endDate) {
              qParams.set("start", form.startDate);
              qParams.set("end", form.endDate);
            }
            if (mode === "RENT") appendMeasurementParams(qParams, customMeasurements);
            return (
              <div className="rounded-md border border-black/15 bg-[#f2f7f4] p-4 space-y-2.5 text-[12.5px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-[#0b2e22] flex items-center gap-1.5">
                    <FileText className="w-4 h-4 text-[#136c45]" />
                    {isCustomSize ? "Customized Estimate" : "Estimated Summary"}
                  </p>
                  <span className="text-[11px] font-medium text-[#5b7669]">
                    Quote available after admin approval
                  </span>
                </div>
                {isCustomSize && measurementPricing && (
                  <p className="text-[11.5px] font-medium text-[#136c45] bg-[#5fd194]/15 rounded px-2.5 py-1">
                    Size: {measurementPricing.displayLabel}
                  </p>
                )}
                <dl className="divide-y divide-black/[0.06]">
                  <div className="py-1 flex justify-between">
                    <dt className="text-[#3d594c]">Subtotal</dt>
                    <dd className="font-medium">{formatCurrency(modalQuote.subtotal)}</dd>
                  </div>
                  <div className="py-1 flex justify-between">
                    <dt className="text-[#3d594c]">
                      Estimated Tax / GST ({modalQuote.taxRatePercent}%)
                    </dt>
                    <dd className="font-medium">{formatCurrency(modalQuote.taxAmount)}</dd>
                  </div>
                  {modalQuote.securityDeposit > 0 && (
                    <div className="py-1 flex justify-between">
                      <dt className="text-[#3d594c]">Security Deposit (Refundable)</dt>
                      <dd className="font-medium">{formatCurrency(modalQuote.securityDeposit)}</dd>
                    </div>
                  )}
                  <div className="pt-1.5 flex justify-between text-[13.5px] font-bold text-[#0b2e22]">
                    <dt>Estimated Total Payable</dt>
                    <dd>{formatCurrency(modalQuote.estimatedTotal)}</dd>
                  </div>
                </dl>
                <p className="text-[11.5px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2.5 py-1.5">
                  After approval: <strong>Full Payment (100%)</strong> of{" "}
                  <strong>{formatCurrency(modalQuote.estimatedTotal)}</strong> settles your order.
                </p>
                <p className="text-[11.5px] text-[#4c695b]">
                  No payment is taken now. Admin verifies availability and confirms the final
                  quotation.
                </p>
              </div>
            );
          })()}

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-black/10">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || (mode === "RENT" && availResult !== null && !availResult.available)}
              className="btn-primary"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === "BUY" ? "Submit Purchase Request" : "Submit Rental Request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
