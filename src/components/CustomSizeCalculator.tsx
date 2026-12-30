"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight, RotateCcw, Ruler, Sliders } from "lucide-react";
import { formatCurrency } from "@/lib/format";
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

export function CustomSizeCalculator({
  targetProductSlug = "product-placeholder-001",
  taxRatePercent = 18,
}: {
  targetProductSlug?: string;
  taxRatePercent?: number;
}) {
  const [unit, setUnit] = useState<MeasurementUnit>(DEFAULT_MEASUREMENTS.unit);
  const [width, setWidth] = useState<number>(6);
  const [height, setHeight] = useState<number>(3);
  const [quantity, setQuantity] = useState<number>(1);
  const [rentalDays, setRentalDays] = useState<number>(1);

  const pricing = useMemo(
    () => computeMeasurementPricing({ width, height, unit }),
    [width, height, unit]
  );

  const safeQty = Math.max(1, Math.round(Number(quantity) || 1));
  const safeDays = Math.max(1, Math.round(Number(rentalDays) || 1));
  const standardUnitsCount = pricing ? pricing.areaRatio : 0;
  const baseAmount =
    pricing && safeDays > 0
      ? round2(BASE_AMOUNT_INR * standardUnitsCount * safeDays * safeQty)
      : 0;
  const gstAmount = round2((baseAmount * taxRatePercent) / 100);
  const estimatedTotal = round2(baseAmount + gstAmount);

  function handleUnitChange(nextUnit: MeasurementUnit) {
    if (nextUnit === unit) return;
    if (pricing) {
      setWidth(fromMillimetres(pricing.widthMm, nextUnit));
      setHeight(fromMillimetres(pricing.heightMm, nextUnit));
    }
    setUnit(nextUnit);
  }

  function handleReset() {
    setUnit("ft");
    setWidth(BASE_WIDTH_FT);
    setHeight(BASE_HEIGHT_FT);
    setQuantity(1);
    setRentalDays(1);
  }

  const quoteHref = useMemo(() => {
    const params = new URLSearchParams();
    if (width > 0) params.set("w", String(round2(width)));
    if (height > 0) params.set("h", String(round2(height)));
    params.set("unit", unit);
    params.set("qty", String(safeQty));
    params.set("days", String(safeDays));
    return `/products/${targetProductSlug}/rental-quotation?${params.toString()}`;
  }, [targetProductSlug, width, height, unit, safeQty, safeDays]);

  return (
    <section
      id="custom-size"
      className="corner-card rounded-md bg-white overflow-hidden scroll-mt-24 border border-[#0e7a4d]/20"
    >
      <div className="px-6 py-4 bg-gradient-to-r from-[#07291d] via-[#0b3e2b] to-[#0e6b43] text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-lg bg-[#a0cb3a]/20 border border-[#a0cb3a]/50 flex items-center justify-center shrink-0">
            <Ruler className="w-4 h-4 text-[#a0cb3a]" />
          </span>
          <div>
            <h2 className="text-[20px] sm:text-[22px] font-semibold leading-tight">
              Design Your Display
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 hover:bg-white/20 px-3.5 py-1.5 text-[12px] font-medium text-white transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Standard
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-0">
        {/* LEFT: Live Animated Dimension Preview */}
        <div className="lg:col-span-6 bg-[#030e0a] flex flex-col justify-center">
          <DimensionDisplayPreview
            width={width}
            height={height}
            unit={unit}
            quantity={safeQty}
            productName="Custom LED Display"
          />
        </div>

        {/* RIGHT: Size Inputs & Instant Price Estimate */}
        <div className="lg:col-span-6 p-6 sm:p-7 space-y-5 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#0b2e22]">
              <Sliders className="w-4 h-4 text-[#136c45]" />
              Choose Unit &amp; Dimensions
            </div>
            <div className="inline-flex rounded-full border border-black/15 bg-[#f2f7f4] p-0.5">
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
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              ...MEASUREMENT_PRESETS,
              { label: "6 × 3 ft", width: 6, height: 3, unit: "ft" as MeasurementUnit },
              { label: "10 × 6 ft", width: 10, height: 6, unit: "ft" as MeasurementUnit },
              { label: "12 × 6 ft", width: 12, height: 6, unit: "ft" as MeasurementUnit },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setUnit(preset.unit);
                  setWidth(preset.width);
                  setHeight(preset.height);
                }}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border cursor-pointer transition-colors ${
                  unit === preset.unit &&
                  Math.abs(width - preset.width) < 0.01 &&
                  Math.abs(height - preset.height) < 0.01
                    ? "bg-gradient-to-r from-[#a0cb3a] to-[#56d692] text-[#062419] border-[#07291d]/30 font-bold"
                    : "bg-[#f2f7f4] text-[#2b4b3d] border-black/10 hover:border-[#0e7a4d]"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="cs-width" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                Width ({unit})
              </label>
              <input
                id="cs-width"
                type="number"
                min={unit === "ft" ? 0.01 : 1}
                step="any"
                value={width || ""}
                onChange={(e) => setWidth(Math.max(0, Number(e.target.value) || 0))}
                className="input-field !py-2 bg-white"
              />
            </div>
            <div>
              <label htmlFor="cs-height" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                Height ({unit})
              </label>
              <input
                id="cs-height"
                type="number"
                min={unit === "ft" ? 0.01 : 1}
                step="any"
                value={height || ""}
                onChange={(e) => setHeight(Math.max(0, Number(e.target.value) || 0))}
                className="input-field !py-2 bg-white"
              />
            </div>
            <div>
              <label htmlFor="cs-days" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                Days
              </label>
              <input
                id="cs-days"
                type="number"
                min={1}
                max={365}
                step={1}
                value={rentalDays || ""}
                onChange={(e) =>
                  setRentalDays(Math.max(1, Math.min(365, Math.round(Number(e.target.value) || 1))))
                }
                className="input-field !py-2 bg-white"
              />
            </div>
            <div>
              <label htmlFor="cs-qty" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                Quantity
              </label>
              <input
                id="cs-qty"
                type="number"
                min={1}
                max={1000}
                step={1}
                value={quantity || ""}
                onChange={(e) =>
                  setQuantity(Math.max(1, Math.min(1000, Math.round(Number(e.target.value) || 1))))
                }
                className="input-field !py-2 bg-white"
              />
            </div>
          </div>

          {/* Price Breakdown */}
          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px]">
            <div className="rounded-md bg-[#f2f7f4] border border-black/[0.08] p-2.5">
              <dt className="text-[10.5px] uppercase tracking-wider text-[#5b7669]">
                Standard Units
              </dt>
              <dd className="text-[16px] font-bold text-[#0b2e22] mt-0.5">
                {pricing ? standardUnitsCount : "—"}
              </dd>
            </div>
            <div className="rounded-md bg-[#f2f7f4] border border-black/[0.08] p-2.5">
              <dt className="text-[10.5px] uppercase tracking-wider text-[#5b7669]">
                Rental Amount
              </dt>
              <dd className="text-[16px] font-bold text-[#0b2e22] mt-0.5">
                {formatCurrency(baseAmount)}
              </dd>
            </div>
            <div className="rounded-md bg-[#f2f7f4] border border-black/[0.08] p-2.5">
              <dt className="text-[10.5px] uppercase tracking-wider text-[#5b7669]">
                GST ({taxRatePercent}%)
              </dt>
              <dd className="text-[16px] font-semibold text-[#2b4b3d] mt-0.5">
                {formatCurrency(gstAmount)}
              </dd>
            </div>
            <div className="rounded-md bg-gradient-to-br from-[#07291d] to-[#0e6b43] text-white p-2.5 shadow-sm">
              <dt className="text-[10.5px] uppercase tracking-wider text-[#cfead9]">
                Estimated Total
              </dt>
              <dd className="text-[16px] font-bold text-[#a0cb3a] mt-0.5">
                {formatCurrency(estimatedTotal)}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[12px] text-[#4c695b]">
              Estimate only. Final quotation and security deposit confirmed by admin.
            </p>
            <Link
              href={quoteHref}
              className={`btn-primary no-underline shrink-0 ${
                !pricing ? "pointer-events-none opacity-60" : ""
              }`}
            >
              Request Custom Size Quote
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
