import {
  BASE_AMOUNT_INR,
  computeMeasurementPricing,
  round2,
  type MeasurementUnit,
} from "@/lib/measurements";

export interface CartDimensions {
  customWidth: number;
  customHeight: number;
  measurementUnit: MeasurementUnit;
  standardUnitsCount: number;
}

const DIM_TAG = "::dim:";

function fmtDimNum(n: number): string {
  const r = round2(n);
  return Number.isInteger(r) ? String(r) : String(r);
}

export function buildCartItemKey(params: {
  mode: "BUY" | "RENT";
  productId: string;
  startDate?: string;
  endDate?: string;
  width?: number;
  height?: number;
  unit?: MeasurementUnit;
}): string {
  const base =
    params.mode === "RENT"
      ? `RENT:${params.productId}:${params.startDate || ""}:${params.endDate || ""}`
      : `BUY:${params.productId}`;
  if (
    params.width &&
    params.height &&
    Number.isFinite(params.width) &&
    Number.isFinite(params.height) &&
    params.width > 0 &&
    params.height > 0
  ) {
    const u: MeasurementUnit = params.unit === "mm" ? "mm" : "ft";
    return `${base}${DIM_TAG}${fmtDimNum(params.width)}x${fmtDimNum(params.height)}:${u}`;
  }
  return base;
}

export function parseCartItemDimensions(itemKey: string): CartDimensions | null {
  const idx = itemKey.indexOf(DIM_TAG);
  if (idx === -1) return null;
  const spec = itemKey.slice(idx + DIM_TAG.length);
  const match = /^([0-9]+(?:\.[0-9]+)?)x([0-9]+(?:\.[0-9]+)?):(ft|mm)$/i.exec(spec);
  if (!match) return null;
  const w = Number(match[1]);
  const h = Number(match[2]);
  const u: MeasurementUnit = match[3].toLowerCase() === "mm" ? "mm" : "ft";
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return null;
  const pricing = computeMeasurementPricing({ width: w, height: h, unit: u });
  return {
    customWidth: w,
    customHeight: h,
    measurementUnit: u,
    standardUnitsCount: pricing ? pricing.areaRatio : 1,
  };
}

export function formatDimensionsLabel(
  width?: number,
  height?: number,
  unit?: MeasurementUnit
): string | null {
  if (!width || !height || width <= 0 || height <= 0) return null;
  return `${fmtDimNum(width)} × ${fmtDimNum(height)} ${unit || "ft"}`;
}

export function computeRentalUnitRateForDimensions(
  baseRate: number = BASE_AMOUNT_INR,
  dims?: { customWidth?: number; customHeight?: number; measurementUnit?: MeasurementUnit } | null
): number {
  if (!dims?.customWidth || !dims?.customHeight) return baseRate;
  const pricing = computeMeasurementPricing({
    width: dims.customWidth,
    height: dims.customHeight,
    unit: dims.measurementUnit === "mm" ? "mm" : "ft",
  });
  return pricing ? round2(baseRate * pricing.areaRatio) : baseRate;
}
