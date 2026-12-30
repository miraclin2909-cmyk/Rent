"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Calendar, Ruler, ShoppingBag, ShoppingCart, X } from "lucide-react";
import { DimensionDisplayPreview } from "@/components/DimensionDisplayPreview";
import {
  BASE_AMOUNT_INR,
  MEASUREMENT_PRESETS,
  MEASUREMENT_UNITS,
  computeMeasurementPricing,
  fromMillimetres,
  round2,
  type MeasurementUnit,
} from "@/lib/measurements";
import {
  addDaysToDateString,
  calculateInclusiveRentalDays,
  getTodayDateString,
} from "@/lib/rental-dates";
import { formatCurrency } from "@/lib/format";

export type DimensionModalAction = "RENT" | "BUY" | "CART";

export interface DimensionModalResult {
  action: DimensionModalAction;
  cartMode: "RENT" | "BUY";
  width: number;
  height: number;
  unit: MeasurementUnit;
  quantity: number;
  startDate?: string;
  endDate?: string;
}

export interface DimensionModalProduct {
  id: string;
  sku: string;
  name: string;
  slug: string;
  buyEnabled: boolean;
  rentEnabled: boolean;
  buyPrice: number | null;
  availableQuantity: number;
  minRentalQty?: number;
  maxRentalQty?: number;
}

export function DimensionSelectModal({
  open,
  action,
  product,
  onClose,
  onConfirm,
}: {
  open: boolean;
  action: DimensionModalAction;
  product: DimensionModalProduct;
  onClose: () => void;
  onConfirm: (result: DimensionModalResult) => void;
}) {
  const [mounted, setMounted] = useState(false);

  const today = useMemo(() => getTodayDateString("Asia/Kolkata"), []);
  const tomorrow = useMemo(() => addDaysToDateString(today, 1), [today]);

  // ALWAYS reset dimensions fresh every time the modal opens (never reuse previous addition!)
  const [unit, setUnit] = useState<MeasurementUnit>("ft");
  const [widthInput, setWidthInput] = useState("");
  const [heightInput, setHeightInput] = useState("");
  const [cartMode, setCartMode] = useState<"RENT" | "BUY">(
    product.rentEnabled ? "RENT" : "BUY"
  );
  const [quantity, setQuantity] = useState(1);
  const [startDate, setStartDate] = useState(tomorrow);
  const [endDate, setEndDate] = useState(tomorrow);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setUnit("ft");
    setWidthInput("");
    setHeightInput("");
    setCartMode(product.rentEnabled ? "RENT" : "BUY");
    setQuantity(product.minRentalQty || 1);
    setStartDate(tomorrow);
    setEndDate(tomorrow);
    setErrorMsg(null);
  }, [open, product.id, product.rentEnabled, product.minRentalQty, tomorrow]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const width = Number(widthInput);
  const height = Number(heightInput);
  const hasValidDims =
    widthInput.trim() !== "" &&
    heightInput.trim() !== "" &&
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0;

  const pricing = useMemo(
    () => (hasValidDims ? computeMeasurementPricing({ width, height, unit }) : null),
    [hasValidDims, width, height, unit]
  );

  const rentalDays = useMemo(
    () => calculateInclusiveRentalDays(startDate, endDate),
    [startDate, endDate]
  );

  const previewRate = useMemo(() => {
    if (!pricing) return null;
    if (action === "BUY" || (action === "CART" && cartMode === "BUY")) {
      return product.buyPrice ?? null;
    }
    const days = Math.max(1, rentalDays);
    return round2(BASE_AMOUNT_INR * pricing.areaRatio * days * Math.max(1, quantity));
  }, [pricing, action, cartMode, product.buyPrice, rentalDays, quantity]);

  function handleUnitChange(nextUnit: MeasurementUnit) {
    if (nextUnit === unit) return;
    if (pricing) {
      setWidthInput(String(fromMillimetres(pricing.widthMm, nextUnit)));
      setHeightInput(String(fromMillimetres(pricing.heightMm, nextUnit)));
    }
    setUnit(nextUnit);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!hasValidDims || !pricing) {
      setErrorMsg("Please enter valid positive Width and Height dimensions to continue.");
      return;
    }
    if (action === "CART" && cartMode === "RENT" && rentalDays <= 0) {
      setErrorMsg("End date cannot be earlier than start date.");
      return;
    }
    if (action === "CART" && cartMode === "BUY" && product.availableQuantity <= 0) {
      setErrorMsg("This product is currently out of stock for purchase.");
      return;
    }
    onConfirm({
      action,
      cartMode,
      width: round2(width),
      height: round2(height),
      unit,
      quantity: Math.max(1, Math.round(quantity || 1)),
      ...(action === "CART" && cartMode === "RENT" ? { startDate, endDate } : {}),
    });
  }

  if (!mounted || !open) return null;

  const isRentFlow = action === "RENT" || (action === "CART" && cartMode === "RENT");
  const titleText = "Design Your Display";

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-[2px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={titleText}
      onClick={onClose}
    >
      <div
        className="corner-card w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-md bg-white my-auto shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 bg-gradient-to-r from-[#07291d] to-[#0e6b43] text-white flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2 min-w-0">
            <Ruler className="w-4 h-4 text-[#a0cb3a] shrink-0" />
            <h2 className="text-[16px] font-semibold truncate">{titleText}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dimension selector"
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="[&>div]:!aspect-[16/7.5] sm:[&>div]:!aspect-[16/7.8]">
          <DimensionDisplayPreview
            width={hasValidDims ? width : 0}
            height={hasValidDims ? height : 0}
            unit={unit}
            quantity={quantity}
            productName={product.name}
          />
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-[12.5px] text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {action === "CART" && product.rentEnabled && product.buyEnabled && (
            <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-[#f2f7f4] border border-black/10">
              <button
                type="button"
                onClick={() => setCartMode("RENT")}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
                  cartMode === "RENT"
                    ? "bg-[#0e7a4d] text-white shadow-sm"
                    : "text-[#3d594c] hover:text-[#0b2e22]"
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                Rent
              </button>
              <button
                type="button"
                onClick={() => setCartMode("BUY")}
                className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
                  cartMode === "BUY"
                    ? "bg-[#07291d] text-white shadow-sm"
                    : "text-[#3d594c] hover:text-[#0b2e22]"
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Buy
              </button>
            </div>
          )}

          {/* Unit toggle + quick presets */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-[#0b2e22]">
              Required Dimensions *
            </span>
            <div className="inline-flex rounded-full border border-black/15 bg-[#f2f7f4] p-0.5">
              {MEASUREMENT_UNITS.map((u) => (
                <button
                  key={u.value}
                  type="button"
                  onClick={() => handleUnitChange(u.value)}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="dm-width" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                Width ({unit}) *
              </label>
              <input
                id="dm-width"
                type="number"
                required
                min={unit === "ft" ? 0.01 : 1}
                step="any"
                autoFocus
                placeholder={unit === "ft" ? "e.g. 6" : "e.g. 1829"}
                value={widthInput}
                onChange={(e) => {
                  setWidthInput(e.target.value);
                  setErrorMsg(null);
                }}
                className="input-field bg-white"
              />
            </div>
            <div>
              <label htmlFor="dm-height" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                Height ({unit}) *
              </label>
              <input
                id="dm-height"
                type="number"
                required
                min={unit === "ft" ? 0.01 : 1}
                step="any"
                placeholder={unit === "ft" ? "e.g. 3" : "e.g. 914"}
                value={heightInput}
                onChange={(e) => {
                  setHeightInput(e.target.value);
                  setErrorMsg(null);
                }}
                className="input-field bg-white"
              />
            </div>
          </div>

          {action === "CART" && isRentFlow && (
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label htmlFor="dm-start" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                  Start Date *
                </label>
                <input
                  id="dm-start"
                  type="date"
                  required
                  min={today}
                  value={startDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setStartDate(next);
                    if (next && endDate && endDate < next) setEndDate(next);
                  }}
                  className="input-field !px-2 !text-[12.5px]"
                />
              </div>
              <div>
                <label htmlFor="dm-end" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                  End Date *
                </label>
                <input
                  id="dm-end"
                  type="date"
                  required
                  min={startDate || today}
                  value={endDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    setEndDate(next < startDate ? startDate : next);
                  }}
                  className="input-field !px-2 !text-[12.5px]"
                />
              </div>
              <div>
                <label htmlFor="dm-qty" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                  Qty *
                </label>
                <input
                  id="dm-qty"
                  type="number"
                  required
                  min={product.minRentalQty || 1}
                  max={product.maxRentalQty || 100}
                  step={1}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(Math.max(1, Math.min(product.maxRentalQty || 100, Math.round(Number(e.target.value) || 1))))
                  }
                  className="input-field !px-2.5"
                />
              </div>
            </div>
          )}

          {action === "CART" && !isRentFlow && (
            <div>
              <label htmlFor="dm-buy-qty" className="block text-[11.5px] font-semibold text-[#1d3c30] mb-1">
                Quantity *
              </label>
              <input
                id="dm-buy-qty"
                type="number"
                required
                min={1}
                max={Math.max(1, product.availableQuantity)}
                step={1}
                value={quantity}
                onChange={(e) =>
                  setQuantity(
                    Math.max(
                      1,
                      Math.min(Math.max(1, product.availableQuantity), Math.round(Number(e.target.value) || 1))
                    )
                  )
                }
                className="input-field"
              />
            </div>
          )}

          {hasValidDims && (
            <div className="rounded-md bg-[#f2f7f4] border border-emerald-200 px-3.5 py-2.5 flex items-center justify-between gap-2 text-[12.5px]">
              <span className="text-[#1d3c30] font-medium">
                Selected:{" "}
                <strong className="font-mono text-[#0b2e22]">
                  {round2(width)} × {round2(height)} {unit}
                </strong>
              </span>
              {previewRate !== null && isRentFlow && (
                <span className="font-bold text-[#0e7a4d]">
                  Est. {formatCurrency(previewRate)}
                </span>
              )}
            </div>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={!hasValidDims}
              className="btn-primary flex-1 !py-2.5 cursor-pointer disabled:opacity-50"
            >
              {action === "RENT" ? (
                <>
                  <Calendar className="w-4 h-4" />
                  Continue to Rent
                </>
              ) : action === "BUY" ? (
                <>
                  <ShoppingBag className="w-4 h-4" />
                  Continue to Buy
                </>
              ) : (
                <>
                  <ShoppingCart className="w-4 h-4" />
                  Add to Cart ({cartMode === "RENT" ? "Rent" : "Buy"})
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary !py-2.5 cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
