"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Loader2, RotateCcw, Ruler, Send } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/format";
import {
  DEFAULT_MEASUREMENTS,
  MEASUREMENT_PRESETS,
  MEASUREMENT_UNITS,
  appendMeasurementParams,
  calculateCustomTotal,
  computeMeasurementPricing,
  fromMillimetres,
  round2,
  type CustomMeasurementsInput,
  type MeasurementUnit,
} from "@/lib/measurements";

export function MeasurementCustomizer({
  productId,
  productSlug,
  productSku,
  mode,
  quantity,
  onQuantityChange,
  rentalBasis,
  durationDays,
  startDate,
  endDate,
  taxRatePercent = 18,
  isAuthenticated,
  value,
  onChange,
  applyToOrder,
  onApplyToOrderChange,
}: {
  productId: string;
  productSlug: string;
  productSku: string;
  mode: "RENT";
  quantity: number;
  onQuantityChange: (nextQty: number) => void;
  rentalBasis?: "DAILY" | "WEEKLY" | "MONTHLY";
  durationDays?: number;
  startDate?: string;
  endDate?: string;
  taxRatePercent?: number;
  isAuthenticated: boolean;
  value: CustomMeasurementsInput;
  onChange: (next: CustomMeasurementsInput) => void;
  applyToOrder: boolean;
  onApplyToOrderChange: (apply: boolean) => void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [qtyInput, setQtyInput] = useState(String(Math.max(1, Math.round(Number(quantity) || 1))));
  const [savedQuote, setSavedQuote] = useState<{
    bookingId: string;
    requestCode: string;
    previewUrl: string;
    pdfUrl: string;
  } | null>(null);

  const pricing = computeMeasurementPricing(value);
  const safeQty = Math.max(1, Math.round(Number(quantity) || 1));

  useEffect(() => {
    setQtyInput(String(safeQty));
  }, [safeQty]);

  const subtotal = pricing ? calculateCustomTotal(pricing.unitPrice, safeQty) : 0;
  const taxAmount = round2((subtotal * taxRatePercent) / 100);
  const totalWithTax = round2(subtotal + taxAmount);

  const quoteParams = new URLSearchParams({
    productId,
    mode,
    qty: String(safeQty),
  });
  if (startDate && endDate) {
    quoteParams.set("start", startDate);
    quoteParams.set("end", endDate);
  }
  appendMeasurementParams(quoteParams, value);
  const quoteQuery = quoteParams.toString();

  function handleUnitChange(nextUnit: MeasurementUnit) {
    if (nextUnit === value.unit) return;
    setSavedQuote(null);
    if (!pricing) {
      onChange({ ...value, unit: nextUnit });
      return;
    }
    onChange({
      unit: nextUnit,
      width: fromMillimetres(pricing.widthMm, nextUnit),
      height: fromMillimetres(pricing.heightMm, nextUnit),
    });
  }

  function applyPreset(preset: { width: number; height: number; unit: MeasurementUnit }) {
    setSavedQuote(null);
    onApplyToOrderChange(true);
    onChange({
      unit: preset.unit,
      width: preset.width,
      height: preset.height,
    });
  }

  function handleReset() {
    setSavedQuote(null);
    onChange({ ...DEFAULT_MEASUREMENTS });
  }

  async function handleSubmitQuotationRequest() {
    if (!pricing) {
      toast.error("Please enter valid positive width and height measurements.");
      return;
    }

    if (!isAuthenticated) {
      const returnParams = new URLSearchParams();
      appendMeasurementParams(returnParams, value);
      returnParams.set("qty", String(safeQty));
      window.location.assign(
        `/login?next=${encodeURIComponent(
          `/products/${productSlug}?${returnParams.toString()}#customize-measurements`
        )}`
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/quotations/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          productId,
          mode,
          width: value.width,
          height: value.height,
          unit: value.unit,
          quantity: safeQty,
          ...(startDate && endDate ? { startDate, endDate } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Could not submit customized quotation request.");
        return;
      }
      setSavedQuote({
        bookingId: data.bookingId,
        requestCode: data.requestCode,
        previewUrl: data.previewUrl,
        pdfUrl: data.pdfUrl,
      });
      toast.success(`Quotation ${data.requestCode} saved and sent to admin for review.`);
    } catch {
      toast.error("Network error while saving customized quotation.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      id="customize-measurements"
      className="mt-5 rounded-md border border-black/15 bg-white p-4 sm:p-5 space-y-4 scroll-mt-28"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Ruler className="w-4 h-4 text-[#136c45]" />
          <h2 className="text-[14.5px] font-semibold text-[#0b2e22]">
            Customized Rental Quotation Calculator
          </h2>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-wider bg-[#07291d] text-[#a0cb3a]">
            {value.unit.toUpperCase()}
          </span>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#4c695b] hover:text-[#07291d] cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset (1.05×0.54 ft)
        </button>
      </div>

      {/* Unit Toggle + Quick Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex rounded-full border border-black/15 bg-[#f2f7f4] p-0.5"
          role="group"
          aria-label="Measurement input unit"
        >
          {MEASUREMENT_UNITS.map((u) => (
            <button
              key={u.value}
              type="button"
              onClick={() => handleUnitChange(u.value)}
              className={`px-3 py-1 rounded-full text-[12px] font-semibold transition-colors cursor-pointer ${
                value.unit === u.value
                  ? "bg-gradient-to-r from-[#07291d] to-[#0e7a4d] text-[#a0cb3a]"
                  : "text-[#3d594c] hover:text-[#07291d]"
              }`}
            >
              {u.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {MEASUREMENT_PRESETS.map((preset) => {
            const presetMmW = preset.unit === "ft" ? preset.width * 304.8 : preset.width;
            const presetMmH = preset.unit === "ft" ? preset.height * 304.8 : preset.height;
            const active =
              pricing &&
              Math.abs(pricing.widthMm - presetMmW) < 1 &&
              Math.abs(pricing.heightMm - presetMmH) < 1;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => applyPreset(preset)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                  active
                    ? "bg-gradient-to-r from-[#a0cb3a] to-[#56d692] text-[#062419] border-[#07291d]/40 font-bold shadow-sm"
                    : "bg-[#f2f7f4] text-[#2b4b3d] border-black/10 hover:border-[#0e7a4d]/50"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inputs: Width, Height, Quantity */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor="m-width" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
            Width ({value.unit}) *
          </label>
          <input
            id="m-width"
            type="number"
            min={value.unit === "ft" ? 0.01 : 1}
            max={value.unit === "ft" ? 1000 : 500000}
            step="any"
            value={value.width || ""}
            onChange={(e) => {
              setSavedQuote(null);
              onApplyToOrderChange(true);
              const num = Number(e.target.value);
              onChange({ ...value, width: Number.isFinite(num) && num >= 0 ? num : 0 });
            }}
            className="input-field !py-2 !text-[13.5px] bg-white"
            placeholder={value.unit === "ft" ? "e.g. 2" : "e.g. 320"}
          />
        </div>

        <div>
          <label htmlFor="m-height" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
            Height ({value.unit}) *
          </label>
          <input
            id="m-height"
            type="number"
            min={value.unit === "ft" ? 0.01 : 1}
            max={value.unit === "ft" ? 1000 : 500000}
            step="any"
            value={value.height || ""}
            onChange={(e) => {
              setSavedQuote(null);
              onApplyToOrderChange(true);
              const num = Number(e.target.value);
              onChange({ ...value, height: Number.isFinite(num) && num >= 0 ? num : 0 });
            }}
            className="input-field !py-2 !text-[13.5px] bg-white"
            placeholder={value.unit === "ft" ? "e.g. 1" : "e.g. 160"}
          />
        </div>

        <div>
          <label htmlFor="m-qty" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
            Quantity *
          </label>
          <input
            id="m-qty"
            type="number"
            min={1}
            max={10000}
            step={1}
            value={qtyInput}
            onChange={(e) => {
              setSavedQuote(null);
              const raw = e.target.value;
              setQtyInput(raw);
              if (raw === "") return;
              const parsed = Math.round(Number(raw));
              if (Number.isFinite(parsed) && parsed >= 1) {
                onQuantityChange(Math.min(10000, parsed));
              }
            }}
            onBlur={() => {
              const parsed = Math.round(Number(qtyInput));
              if (!Number.isFinite(parsed) || parsed < 1) {
                setQtyInput("1");
                onQuantityChange(1);
              } else {
                const clamped = Math.min(10000, parsed);
                setQtyInput(String(clamped));
                onQuantityChange(clamped);
              }
            }}
            className="input-field !py-2 !text-[13.5px] bg-white"
          />
        </div>
      </div>

      {/* Live Pricing Summary */}
      {pricing ? (
        <div className="rounded-md bg-[#f2f7f4] border border-black/10 p-3.5 space-y-2.5 text-[12.5px]">
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[12px]">
            <div className="rounded bg-white border border-black/[0.08] p-2">
              <dt className="text-[10.5px] uppercase tracking-wider text-[#5b7669]">Unit Price</dt>
              <dd className="text-[15px] font-bold text-[#0b2e22] mt-0.5">
                {formatCurrency(pricing.unitPrice)}
              </dd>
            </div>
            <div className="rounded bg-white border border-black/[0.08] p-2">
              <dt className="text-[10.5px] uppercase tracking-wider text-[#5b7669]">
                Amount ({safeQty}×)
              </dt>
              <dd className="text-[15px] font-bold text-[#0b2e22] mt-0.5">
                {formatCurrency(subtotal)}
              </dd>
            </div>
            <div className="rounded bg-white border border-black/[0.08] p-2">
              <dt className="text-[10.5px] uppercase tracking-wider text-[#5b7669]">
                GST ({taxRatePercent}%)
              </dt>
              <dd className="text-[15px] font-semibold text-[#2b4b3d] mt-0.5">
                {formatCurrency(taxAmount)}
              </dd>
            </div>
            <div className="rounded bg-gradient-to-br from-[#07291d] to-[#0e6b43] text-white p-2 shadow-sm">
              <dt className="text-[10.5px] uppercase tracking-wider text-[#d2ebdd]">Total Payable</dt>
              <dd className="text-[15px] font-bold text-[#a0cb3a] mt-0.5">
                {formatCurrency(totalWithTax)}
              </dd>
            </div>
          </dl>

          <label className="flex items-center gap-2 text-[12px] text-[#1d3c30] pt-1 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={applyToOrder}
              onChange={(e) => onApplyToOrderChange(e.target.checked)}
              className="h-4 w-4 accent-[#0e7a4d] cursor-pointer"
            />
            <span>Apply these customized measurements &amp; pricing to Rental booking form</span>
          </label>
        </div>
      ) : (
        <div className="rounded-md bg-amber-50 border border-amber-200 p-3 text-[12.5px] text-amber-900">
          Please enter valid positive Width and Height values to calculate your quote.
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={submitting || !pricing}
          onClick={handleSubmitQuotationRequest}
          className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#a0cb3a] to-[#56d692] hover:brightness-105 text-[#062419] px-5 py-2.5 text-[12.5px] font-bold transition-all cursor-pointer disabled:opacity-60 shadow-sm"
        >
          {submitting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
          {submitting ? "Requesting..." : "Request Quotation"}
        </button>
      </div>

      {savedQuote && (
        <div
          role="status"
          className="rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-[12.5px] text-emerald-950 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Quotation request saved (<span className="font-mono">{savedQuote.requestCode}</span>)
              </p>
              <p className="text-emerald-900/90 text-[12px]">
                Sent to the administrator for review. You can preview and download the quotation
                once the admin sends it.
              </p>
            </div>
          </div>
          <a
            href={`/my-bookings/${savedQuote.bookingId}`}
            className="text-[12px] font-semibold text-emerald-900 underline"
          >
            View Request
          </a>
        </div>
      )}
    </div>
  );
}
