"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Ruler,
} from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/format";
import {
  addDaysToDateString,
  calculateInclusiveRentalDays,
  getTodayDateString,
} from "@/lib/rental-dates";
import { DimensionDisplayPreview } from "@/components/DimensionDisplayPreview";
import {
  BASE_AMOUNT_INR,
  BASE_HEIGHT_FT,
  BASE_WIDTH_FT,
  DEFAULT_MEASUREMENTS,
  MEASUREMENT_PRESETS,
  MEASUREMENT_UNITS,
  computeMeasurementPricing,
  fromMillimetres,
  round2,
  type MeasurementUnit,
} from "@/lib/measurements";
import type { AuthUser } from "@/components/AuthProvider";
import type { ProductDimensionConfig } from "@/lib/product-dimensions";

interface RentalProduct {
  id: string;
  slug: string;
  sku: string;
  name: string;
  shortDescription: string;
  categoryName: string;
  imageUrl: string;
  rentEnabled: boolean;
  minRentalQty: number;
  maxRentalQty: number;
  prepBufferDays: number;
  dimensionConfig?: ProductDimensionConfig;
}

export function RentalQuotationClient({
  product,
  user,
  taxRatePercent,
}: {
  product: RentalProduct;
  user: AuthUser | null;
  taxRatePercent: number;
}) {
  const today = useMemo(() => getTodayDateString("Asia/Kolkata"), []);
  const tomorrow = useMemo(() => addDaysToDateString(today, 1), [today]);
  const plus2Days = useMemo(() => addDaysToDateString(today, 2), [today]);

  const standardOption = product.dimensionConfig?.options?.[0] ?? null;

  const [startDate, setStartDate] = useState(tomorrow);
  const [endDate, setEndDate] = useState(plus2Days);
  const [qtyInput, setQtyInput] = useState(String(product.minRentalQty || 1));
  const [quantity, setQuantity] = useState(product.minRentalQty || 1);
  const [unit, setUnit] = useState<MeasurementUnit>(
    standardOption ? standardOption.unit : DEFAULT_MEASUREMENTS.unit
  );
  const [width, setWidth] = useState<number>(
    standardOption ? standardOption.width : DEFAULT_MEASUREMENTS.width
  );
  const [height, setHeight] = useState<number>(
    standardOption ? standardOption.height : DEFAULT_MEASUREMENTS.height
  );
  const [eventLocation, setEventLocation] = useState("");
  const [pincode, setPincode] = useState("");
  const [customerName, setCustomerName] = useState(user?.fullName ?? "");
  const [customerEmail, setCustomerEmail] = useState(user?.email ?? "");
  const [customerPhone, setCustomerPhone] = useState(user?.phone ?? "");
  const [companyName, setCompanyName] = useState(user?.companyName ?? "");
  const [customerNotes, setCustomerNotes] = useState("");

  const [dimsPreselected, setDimsPreselected] = useState(Boolean(standardOption));
  const [isLockedStandard, setIsLockedStandard] = useState(Boolean(standardOption));
  const [editingDims, setEditingDims] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const u = sp.get("unit");
    const w = Number(sp.get("w"));
    const h = Number(sp.get("h"));
    const q = Number(sp.get("qty"));
    const d = Number(sp.get("days"));
    const presetFlag = sp.get("preset") === "1";
    const isCustomMode = sp.get("custom") === "1";
    if (u === "mm" || u === "ft") setUnit(u);
    if (Number.isFinite(w) && w > 0) setWidth(w);
    if (Number.isFinite(h) && h > 0) setHeight(h);
    if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
      setDimsPreselected(true);
    }
    if (presetFlag || (!isCustomMode && Boolean(standardOption))) {
      setIsLockedStandard(true);
    } else if (isCustomMode) {
      setIsLockedStandard(false);
    }
    if (Number.isFinite(q) && q >= 1) {
      const clamped = Math.min(product.maxRentalQty || 1000, Math.round(q));
      setQuantity(clamped);
      setQtyInput(String(clamped));
    }
    if (Number.isFinite(d) && d >= 1) {
      const clampedDays = Math.min(365, Math.round(d));
      setStartDate(tomorrow);
      setEndDate(addDaysToDateString(tomorrow, clampedDays - 1));
    }
  }, [product.maxRentalQty, tomorrow, standardOption]);

  const [checkingAvail, setCheckingAvail] = useState(false);
  const [availability, setAvailability] = useState<{
    available: boolean;
    availableForWindow: number;
    bufferDays: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    id: string;
    requestCode: string;
    estimatedTotal: number;
    rentalDays: number;
    quantity: number;
  } | null>(null);

  const rentalDays = useMemo(
    () => calculateInclusiveRentalDays(startDate, endDate),
    [startDate, endDate]
  );

  const pricing = useMemo(
    () => computeMeasurementPricing({ width, height, unit }),
    [width, height, unit]
  );

  // Rental Amount = Daily Rate × Number of Standard Units × Number of Rental Days × Quantity
  const standardUnitsCount = pricing ? pricing.areaRatio : 0;
  const baseRentalAmount =
    pricing && rentalDays > 0
      ? round2(BASE_AMOUNT_INR * standardUnitsCount * rentalDays * quantity)
      : 0;
  const gstAmount = round2((baseRentalAmount * taxRatePercent) / 100);
  const estimatedTotal = round2(baseRentalAmount + gstAmount);

  useEffect(() => {
    if (!product.rentEnabled || rentalDays <= 0 || startDate < today) {
      setAvailability(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCheckingAvail(true);
      try {
        const res = await fetch(`/api/products/${product.id}/check-availability`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ startDate, endDate, quantity }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          setAvailability({
            available: Boolean(data.available),
            availableForWindow: Number(data.availableForWindow ?? 0),
            bufferDays: Number(data.bufferDays ?? product.prepBufferDays),
          });
        }
      } catch {
        // Ignore abort errors
      } finally {
        if (!controller.signal.aborted) setCheckingAvail(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [product.id, product.rentEnabled, product.prepBufferDays, startDate, endDate, quantity, rentalDays, today]);

  function handleStartDateChange(nextStart: string) {
    setStartDate(nextStart);
    if (nextStart && endDate && endDate < nextStart) {
      setEndDate(nextStart);
    }
  }

  function handleEndDateChange(nextEnd: string) {
    if (nextEnd && startDate && nextEnd < startDate) {
      setEndDate(startDate);
      toast.info("End date cannot be earlier than the start date.");
      return;
    }
    setEndDate(nextEnd);
  }

  function handleUnitChange(nextUnit: MeasurementUnit) {
    if (nextUnit === unit) return;
    if (pricing) {
      setWidth(fromMillimetres(pricing.widthMm, nextUnit));
      setHeight(fromMillimetres(pricing.heightMm, nextUnit));
    }
    setUnit(nextUnit);
  }

  function updateQty(raw: string) {
    setQtyInput(raw);
    if (raw === "") return;
    const parsed = Math.round(Number(raw));
    if (Number.isFinite(parsed) && parsed >= 1) {
      setQuantity(Math.min(product.maxRentalQty || 1000, parsed));
    }
  }

  function handleQtyBlur() {
    const parsed = Math.round(Number(qtyInput));
    const minQ = product.minRentalQty || 1;
    const maxQ = product.maxRentalQty || 1000;
    const clamped =
      !Number.isFinite(parsed) || parsed < minQ ? minQ : Math.min(maxQ, parsed);
    setQuantity(clamped);
    setQtyInput(String(clamped));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!user) {
      window.location.assign(
        `/login?next=${encodeURIComponent(`/products/${product.slug}/rental-quotation`)}`
      );
      return;
    }

    if (rentalDays <= 0) {
      setErrorMsg("Please select a valid rental period (end date cannot be earlier than start date).");
      return;
    }
    if (!pricing) {
      setErrorMsg("Please enter valid positive dimensions.");
      return;
    }
    if (availability && !availability.available) {
      setErrorMsg("Selected quantity exceeds available stock for those rental dates.");
      return;
    }
    if (eventLocation.trim().length < 5) {
      setErrorMsg("Please enter a complete address / event location.");
      return;
    }
    if (!/^\d{6}$/.test(pincode.trim())) {
      setErrorMsg("Please enter a valid 6-digit pincode.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/quotation-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          requestType: "RENTAL",
          productId: product.id,
          quantity,
          startDate,
          endDate,
          width,
          height,
          measurementUnit: unit,
          eventLocation: eventLocation.trim(),
          pincode: pincode.trim(),
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          companyName: companyName.trim(),
          customerNotes: customerNotes.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Could not submit rental quotation request.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      setSubmitted({
        id: data.quotation.id,
        requestCode: data.quotation.requestCode,
        estimatedTotal: data.quotation.estimatedTotal,
        rentalDays: data.quotation.rentalDays,
        quantity: data.quotation.quantity,
      });
      toast.success(`Rental quotation request ${data.quotation.requestCode} submitted.`);
    } catch {
      const msg = "Network error while submitting rental quotation request.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="max-w-[720px] mx-auto corner-card rounded-md bg-white p-8 sm:p-10 text-center space-y-5">
        <div className="w-14 h-14 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
          <Clock className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <p className="text-[12px] uppercase tracking-[0.12em] font-semibold text-[#136c45]">
            Request Submitted
          </p>
          <h1 className="text-[26px] font-semibold text-[#0b2e22]">
            Waiting for Admin Approval
          </h1>
          <p className="text-[14px] text-[#3d594c]">
            Your rental quotation request for <strong>{product.name}</strong> ({submitted.rentalDays}{" "}
            day(s), Qty {submitted.quantity}) has been sent to the administrator for review. Once
            the administrator accepts your request, you will receive a notification to view your
            quotation details, final pricing, and security deposit.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-5 py-2 text-[12.5px] font-semibold text-amber-900">
          <Clock className="w-4 h-4 text-amber-600" />
          Status: Pending Admin Review
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link href="/products" className="btn-primary no-underline">
            Browse Products
          </Link>
          <Link href="/my-quotations" className="btn-secondary no-underline">
            My Quotations
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1100px] mx-auto space-y-6">
      <div>
        <Link
          href={`/products/${product.slug}`}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#136c45] hover:text-[#0b2e22] no-underline mb-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Product Details
        </Link>
        <h1 className="text-[28px] sm:text-[32px] font-semibold text-[#0b2e22]">
          Rental Quotation
        </h1>
        <p className="text-[14px] text-[#3d594c] mt-0.5">
          Select rental dates, quantity, and dimensions to calculate an estimated rental quotation.
        </p>
      </div>

      {!product.rentEnabled ? (
        <div className="corner-card rounded-md bg-white p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
          <h2 className="text-[18px] font-semibold text-[#0b2e22]">Rental Unavailable</h2>
          <p className="text-[14px] text-[#3d594c]">
            Rental is currently disabled for this product.
          </p>
          <Link href={`/products/${product.slug}`} className="btn-secondary no-underline inline-flex">
            Back to Product
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Product Details & Dynamic Estimate Summary */}
          <div className="lg:col-span-5 space-y-5">
            <div className="corner-card rounded-md bg-white overflow-hidden">
              <DimensionDisplayPreview
                width={width}
                height={height}
                unit={unit}
                quantity={quantity}
                productName={product.name}
              />
              <div className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider font-semibold">
                  <span className="font-mono text-[#5b7669]">{product.sku}</span>
                </div>
                <h2 className="text-[19px] font-semibold text-[#0b2e22]">{product.name}</h2>
                <div className="grid grid-cols-2 gap-2.5 pt-2 text-[12px]">
                  <div className="rounded bg-[#f2f7f4] border border-black/[0.08] p-2.5">
                    <p className="text-[10.5px] uppercase tracking-wider text-[#5b7669] font-semibold">
                      {isLockedStandard ? "Standard Size" : "Standard Unit"}
                    </p>
                    <p className="font-semibold text-[#0b2e22] mt-0.5">
                      {isLockedStandard ? `${width} × ${height} ${unit}` : `${BASE_WIDTH_FT} ft × ${BASE_HEIGHT_FT} ft`}
                    </p>
                  </div>
                  <div className="rounded bg-[#f2f7f4] border border-black/[0.08] p-2.5">
                    <p className="text-[10.5px] uppercase tracking-wider text-[#5b7669] font-semibold">
                      {isLockedStandard ? "Daily Rate" : "Daily Rate / Unit"}
                    </p>
                    <p className="font-semibold text-[#0e7a4d] mt-0.5">
                      {isLockedStandard && pricing
                        ? `${formatCurrency(round2(BASE_AMOUNT_INR * pricing.areaRatio))} / day`
                        : `₹${BASE_AMOUNT_INR} / day`}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="corner-card rounded-md bg-white p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-[#0b2e22]">
                  Estimated Rental Pricing
                </h3>
                <span className="text-[10.5px] uppercase tracking-wider font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                  Estimate Only
                </span>
              </div>

              <dl className="divide-y divide-black/[0.06] text-[13.5px]">
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Rental Duration</dt>
                  <dd className="font-semibold text-[#0b2e22]">
                    {rentalDays > 0 ? `${rentalDays} day(s)` : "Invalid dates"}
                  </dd>
                </div>
                {!isLockedStandard && (
                  <div className="py-2 flex justify-between">
                    <dt className="text-[#3d594c]">Standard Units</dt>
                    <dd className="font-semibold text-[#0b2e22]">
                      {pricing ? standardUnitsCount : "—"}
                    </dd>
                  </div>
                )}
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Quantity</dt>
                  <dd className="font-semibold text-[#0b2e22]">{quantity}</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Base Rental Amount</dt>
                  <dd className="font-semibold text-[#0b2e22]">
                    {formatCurrency(baseRentalAmount)}
                  </dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">GST ({taxRatePercent}%)</dt>
                  <dd className="font-semibold text-[#0b2e22]">{formatCurrency(gstAmount)}</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Security Deposit</dt>
                  <dd className="text-[12.5px] font-medium text-amber-800">
                    To be confirmed by admin
                  </dd>
                </div>
                <div className="pt-3 flex justify-between items-center text-[16px] font-bold text-[#0b2e22]">
                  <dt>Estimated Total</dt>
                  <dd className="text-[#0e7a4d]">{formatCurrency(estimatedTotal)}</dd>
                </div>
              </dl>

              <p className="text-[11.5px] text-amber-900 bg-amber-50 rounded px-3 py-2 border border-amber-200">
                This displayed amount is an <strong>estimate only</strong>. The final quotation and
                security deposit will be confirmed by the administrator before approval.
              </p>
            </div>
          </div>

          {/* RIGHT: Rental Requirements Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 corner-card rounded-md bg-white p-6 sm:p-7 space-y-5"
          >
            <div className="flex items-center gap-2 border-b border-black/10 pb-3.5">
              <Calendar className="w-5 h-5 text-[#136c45]" />
              <h2 className="text-[17px] font-semibold text-[#0b2e22]">
                Rental Requirements
              </h2>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {!user && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-950 flex flex-wrap items-center justify-between gap-3">
                <span>Please sign in to submit this rental quotation request.</span>
                <Link
                  href={`/login?next=${encodeURIComponent(
                    `/products/${product.slug}/rental-quotation`
                  )}`}
                  className="btn-primary !py-2 !px-4 !text-[12.5px] no-underline"
                >
                  Sign In to Continue
                </Link>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="rq-start" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                    Start Date *
                  </label>
                  <input
                    id="rq-start"
                    type="date"
                    required
                    min={today}
                    value={startDate}
                    onChange={(e) => handleStartDateChange(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="rq-end" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                    End Date *
                  </label>
                  <input
                    id="rq-end"
                    type="date"
                    required
                    min={startDate || today}
                    value={endDate}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label htmlFor="rq-qty" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                    Quantity *
                  </label>
                  <input
                    id="rq-qty"
                    type="number"
                    required
                    min={product.minRentalQty || 1}
                    max={product.maxRentalQty || 1000}
                    step={1}
                    value={qtyInput}
                    onChange={(e) => updateQty(e.target.value)}
                    onBlur={handleQtyBlur}
                    className="input-field"
                  />
                </div>
              </div>
            </div>

            {(checkingAvail || availability) && (
              <div
                className={`px-3.5 py-2.5 rounded-md border text-[12.5px] flex items-center gap-2 ${
                  checkingAvail
                    ? "bg-[#f2f7f4] border-black/10 text-[#3d594c]"
                    : availability?.available
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-red-50 border-red-200 text-red-900"
                }`}
              >
                {checkingAvail ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>Checking availability for selected dates...</span>
                  </>
                ) : availability?.available ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Available: <strong>{availability.availableForWindow}</strong> unit(s) (incl.{" "}
                      {availability.bufferDays}d buffer)
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>
                      Insufficient stock — only <strong>{availability?.availableForWindow}</strong>{" "}
                      unit(s) available for these dates
                    </span>
                  </>
                )}
              </div>
            )}

            {/* Dimensions */}
            {isLockedStandard || (dimsPreselected && !editingDims) ? (
              <div className="rounded-md border border-emerald-200 bg-[#f2f7f4] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-[13px] font-semibold text-[#0b2e22]">
                  <Ruler className="w-4 h-4 text-[#136c45]" />
                  {isLockedStandard ? "Standard Size:" : "Selected Size:"}{" "}
                  <strong className="font-mono text-[#0e7a4d]">
                    {width} × {height} {unit}
                  </strong>
                </span>
                {!isLockedStandard && (
                  <button
                    type="button"
                    onClick={() => setEditingDims(true)}
                    className="text-[12px] font-semibold text-[#136c45] hover:text-[#0b2e22] underline cursor-pointer"
                  >
                    Change size
                  </button>
                )}
              </div>
            ) : (
              <div className="rounded-md border border-black/10 bg-[#f2f7f4] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0b2e22]">
                    <Ruler className="w-4 h-4 text-[#136c45]" />
                    Dimensions
                  </span>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-full border border-black/15 bg-white p-0.5">
                      {MEASUREMENT_UNITS.map((u) => (
                        <button
                          key={u.value}
                          type="button"
                          onClick={() => handleUnitChange(u.value)}
                          className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer transition-colors ${
                            unit === u.value
                              ? "bg-[#07291d] text-[#a0cb3a]"
                              : "text-[#3d594c] hover:text-[#07291d]"
                          }`}
                        >
                          {u.label}
                        </button>
                      ))}
                    </div>
                    {dimsPreselected && (
                      <button
                        type="button"
                        onClick={() => setEditingDims(false)}
                        className="text-[11.5px] font-semibold text-[#136c45] hover:text-[#0b2e22] underline cursor-pointer"
                      >
                        Done
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {MEASUREMENT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setUnit(preset.unit);
                        setWidth(preset.width);
                        setHeight(preset.height);
                      }}
                      className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border border-black/10 hover:border-[#0e7a4d] cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="rq-width" className="block text-[11.5px] font-semibold mb-1">
                      Width ({unit})
                    </label>
                    <input
                      id="rq-width"
                      type="number"
                      min={unit === "ft" ? 0.01 : 1}
                      step="any"
                      value={width || ""}
                      onChange={(e) => setWidth(Math.max(0, Number(e.target.value) || 0))}
                      className="input-field bg-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="rq-height" className="block text-[11.5px] font-semibold mb-1">
                      Height ({unit})
                    </label>
                    <input
                      id="rq-height"
                      type="number"
                      min={unit === "ft" ? 0.01 : 1}
                      step="any"
                      value={height || ""}
                      onChange={(e) => setHeight(Math.max(0, Number(e.target.value) || 0))}
                      className="input-field bg-white"
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="rq-name" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Full Name *
                </label>
                <input
                  id="rq-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="rq-email" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Email Address *
                </label>
                <input
                  id="rq-email"
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="rq-phone" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Phone Number
                </label>
                <input
                  id="rq-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="input-field"
                  placeholder="+91 ..."
                />
              </div>
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="rq-location" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                    Address / Event Location *
                  </label>
                  <input
                    id="rq-location"
                    type="text"
                    required
                    value={eventLocation}
                    onChange={(e) => setEventLocation(e.target.value)}
                    className="input-field"
                    placeholder="Street address / venue / city"
                  />
                </div>
                <div>
                  <label htmlFor="rq-pincode" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                    Pincode *
                  </label>
                  <input
                    id="rq-pincode"
                    type="text"
                    required
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    title="Please enter a valid 6-digit pincode"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    className="input-field"
                    placeholder="6-digit pincode"
                  />
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="rq-notes" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                Additional Requirements / Notes
              </label>
              <textarea
                id="rq-notes"
                rows={3}
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
                className="input-field"
                placeholder="Setup instructions, power needs, delivery timing..."
              />
            </div>

            <button
              type="submit"
              disabled={
                submitting ||
                !user ||
                rentalDays <= 0 ||
                !pricing ||
                Boolean(availability && !availability.available)
              }
              className="btn-primary w-full !py-3 !text-[15px]"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Submit Rental Quotation Request
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
