export type MeasurementUnit = "ft" | "mm";

export interface CustomMeasurementsInput {
  width: number;
  height: number;
  unit: MeasurementUnit;
}

export interface ComputedMeasurementPricing {
  unit: MeasurementUnit;
  inputWidth: number;
  inputHeight: number;
  widthMm: number;
  heightMm: number;
  areaMm2: number;
  baseWidthMm: number;
  baseHeightMm: number;
  baseAreaMm2: number;
  baseAmount: number;
  pricePerMm2: number;
  areaRatio: number;
  unitPrice: number;
  isBaseStandard: boolean;
  displayLabel: string;
  summaryLabel: string;
  compactSpecLabel: string;
  formulaLabel: string;
}

/**
 * OFFICIAL FIXED RENTAL PRICING STANDARD
 * - Base width: 1.05 ft (320.04 mm)
 * - Base height: 0.54 ft (164.592 mm)
 * - Base area: 1.05 x 0.54 = 0.567 ft² (52,676.02368 mm²)
 * - Base amount: ₹125 per standard unit (Rental only)
 *
 * NOTE: Feet (ft) is the default CUSTOMER INPUT UNIT, and 1.05 ft × 0.54 ft = ₹125
 * is the FIXED rental pricing standard regardless of which input unit the customer selects.
 */
export const BASE_WIDTH_FT = 1.05;
export const BASE_HEIGHT_FT = 0.54;
export const BASE_AREA_FT2 = BASE_WIDTH_FT * BASE_HEIGHT_FT; // 0.567 ft²
export const MM_PER_FOOT = 304.8;
const BASE_WIDTH_MM_RAW = BASE_WIDTH_FT * MM_PER_FOOT; // 320.04 mm
const BASE_HEIGHT_MM_RAW = BASE_HEIGHT_FT * MM_PER_FOOT; // 164.592 mm
export const BASE_WIDTH_MM = round2(BASE_WIDTH_MM_RAW); // 320.04 mm
export const BASE_HEIGHT_MM = round2(BASE_HEIGHT_MM_RAW); // 164.59 mm
export const BASE_AREA_MM2 = BASE_WIDTH_MM_RAW * BASE_HEIGHT_MM_RAW; // 52,676.02368 mm²
export const BASE_AMOUNT_INR = 125;
export const PRICE_PER_MM2 = BASE_AMOUNT_INR / BASE_AREA_MM2;

export const DEFAULT_MEASUREMENT_UNIT: MeasurementUnit = "ft";

/** Default customer starter input in FEET: the standard rental unit (1.05 × 0.54 ft). */
export const DEFAULT_MEASUREMENTS: CustomMeasurementsInput = {
  width: BASE_WIDTH_FT,
  height: BASE_HEIGHT_FT,
  unit: DEFAULT_MEASUREMENT_UNIT,
};

export const MEASUREMENT_UNITS: Array<{
  value: MeasurementUnit;
  label: string;
  shortLabel: string;
}> = [
  { value: "ft", label: "Feet (ft)", shortLabel: "ft" },
  { value: "mm", label: "Millimetres (mm)", shortLabel: "mm" },
];

export const MEASUREMENT_PRESETS: Array<{
  label: string;
  width: number;
  height: number;
  unit: MeasurementUnit;
}> = [
  { label: "1.05 × 0.54 ft", width: 1.05, height: 0.54, unit: "ft" },
  { label: "2 × 1 ft", width: 2, height: 1, unit: "ft" },
  { label: "4 × 2 ft", width: 4, height: 2, unit: "ft" },
  { label: "8 × 4 ft", width: 8, height: 4, unit: "ft" },
];

export function round2(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function normalizeMeasurementUnit(raw?: string | null): MeasurementUnit {
  const lower = (raw || "").trim().toLowerCase();
  if (lower === "mm") return "mm";
  return "ft";
}

export function toMillimetres(value: number, unit: MeasurementUnit): number {
  return unit === "ft" ? value * MM_PER_FOOT : value;
}

export function fromMillimetres(mm: number, targetUnit: MeasurementUnit): number {
  if (targetUnit === "mm") return round2(mm);
  return round2(mm / MM_PER_FOOT);
}

function fmtNum(n: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 2,
  }).format(round2(n));
}

export function computeMeasurementPricing(
  input: CustomMeasurementsInput | null | undefined
): ComputedMeasurementPricing | null {
  if (!input) return null;
  const unit = normalizeMeasurementUnit(input.unit);
  const inputWidth = Number(input.width);
  const inputHeight = Number(input.height);

  if (
    !Number.isFinite(inputWidth) ||
    inputWidth <= 0 ||
    !Number.isFinite(inputHeight) ||
    inputHeight <= 0
  ) {
    return null;
  }

  // Always convert customer input to millimetres before calculating price (unrounded for accuracy)
  const widthMmRaw = toMillimetres(inputWidth, unit);
  const heightMmRaw = toMillimetres(inputHeight, unit);
  const areaMm2Raw = widthMmRaw * heightMmRaw;

  const widthMm = round2(widthMmRaw);
  const heightMm = round2(heightMmRaw);
  const areaMm2 = round2(areaMm2Raw);

  // Official rental formula: (widthMm × heightMm) × (₹125 / (1.05×304.8 × 0.54×304.8))
  const rawUnitPrice = areaMm2Raw * PRICE_PER_MM2;
  const unitPrice = round2(rawUnitPrice);
  const areaRatio = round2(areaMm2Raw / BASE_AREA_MM2);

  const isBaseStandard =
    Math.abs(widthMmRaw - BASE_WIDTH_MM_RAW) < 0.5 &&
    Math.abs(heightMmRaw - BASE_HEIGHT_MM_RAW) < 0.5;

  const enteredText = `${fmtNum(inputWidth)} × ${fmtNum(inputHeight)} ${unit}`;
  const mmText = `${fmtNum(widthMm)} × ${fmtNum(heightMm)} mm`;
  const summaryLabel =
    unit === "ft"
      ? `${enteredText} (${mmText} | ${fmtNum(areaMm2)} mm²)`
      : `${mmText} (${fmtNum(areaMm2)} mm²)`;

  const compactSpecLabel =
    unit === "ft"
      ? `${fmtNum(inputWidth)}x${fmtNum(inputHeight)} ft (${fmtNum(widthMm)}x${fmtNum(heightMm)} mm | ${fmtNum(areaMm2)} mm2)`
      : `${fmtNum(widthMm)}x${fmtNum(heightMm)} mm (${fmtNum(areaMm2)} mm2)`;

  const formulaLabel = `(${fmtNum(widthMm)} mm × ${fmtNum(heightMm)} mm = ${fmtNum(
    areaMm2
  )} mm²) × (₹${BASE_AMOUNT_INR} / ${fmtNum(BASE_AREA_MM2)} mm²) = ₹${unitPrice.toFixed(2)} / unit`;

  return {
    unit,
    inputWidth: round2(inputWidth),
    inputHeight: round2(inputHeight),
    widthMm,
    heightMm,
    areaMm2,
    baseWidthMm: BASE_WIDTH_MM,
    baseHeightMm: BASE_HEIGHT_MM,
    baseAreaMm2: round2(BASE_AREA_MM2),
    baseAmount: BASE_AMOUNT_INR,
    pricePerMm2: PRICE_PER_MM2,
    areaRatio,
    unitPrice,
    isBaseStandard,
    displayLabel: enteredText,
    summaryLabel,
    compactSpecLabel,
    formulaLabel,
  };
}

export function calculateCustomTotal(
  unitPrice: number,
  quantity: number
): number {
  const safeQty = Math.max(1, Math.round(Number(quantity) || 1));
  return round2(unitPrice * safeQty);
}

export function buildCustomMeasurementNote(
  pricing: ComputedMeasurementPricing,
  quantity: number,
  totalAmount: number
): string {
  return `[Custom Measurements: ${pricing.summaryLabel} | Base: ${BASE_WIDTH_FT}x${BASE_HEIGHT_FT} ft = INR ${BASE_AMOUNT_INR} | Unit: INR ${pricing.unitPrice.toFixed(
    2
  )} | Qty: ${quantity} | Total: INR ${totalAmount.toFixed(2)}]`;
}

export function parseMeasurementsFromParams(
  sp: Record<string, string | undefined>
): CustomMeasurementsInput | null {
  // Support mWid & mHgt (preferred) as well as legacy mLen & mWid
  const rawWidth = sp.mWid ?? sp.mWidth ?? sp.mLen;
  const rawHeight = sp.mHgt ?? sp.mHeight;
  if (!rawWidth || !rawHeight) return null;

  const width = Number(rawWidth);
  const height = Number(rawHeight);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    return null;
  }

  return {
    width,
    height,
    unit: normalizeMeasurementUnit(sp.mUnit),
  };
}

export function appendMeasurementParams(
  params: URLSearchParams,
  input: CustomMeasurementsInput | null | undefined
): void {
  if (!input) return;
  if (!(input.width > 0) || !(input.height > 0)) return;
  params.set("mWid", String(round2(input.width)));
  params.set("mHgt", String(round2(input.height)));
  params.set("mUnit", normalizeMeasurementUnit(input.unit));
  params.delete("mLen");
}
