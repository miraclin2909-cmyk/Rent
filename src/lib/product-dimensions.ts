import { z } from "zod";
import {
  BASE_AMOUNT_INR,
  computeMeasurementPricing,
  round2,
  type MeasurementUnit,
} from "@/lib/measurements";

export function computeDailyRentalRateForSize(
  opt: Pick<DimensionOption, "width" | "height" | "unit"> | null | undefined
): number {
  if (!opt) return BASE_AMOUNT_INR;
  const pricing = computeMeasurementPricing({
    width: opt.width,
    height: opt.height,
    unit: opt.unit,
  });
  if (!pricing) return BASE_AMOUNT_INR;
  return round2(BASE_AMOUNT_INR * pricing.areaRatio);
}

export interface DimensionOption {
  id: string;
  width: number;
  height: number;
  unit: MeasurementUnit;
  label?: string;
}

export interface ProductDimensionConfig {
  allowCustom: boolean;
  options: DimensionOption[];
}

export const PRODUCT_DIMENSIONS_SETTING_KEY = "product_dimensions";

// Standard catalog products start with NO hardcoded fallback sizes and NO Customise option.
// Customization lives separately beyond standard catalog products (/products#custom-size).
export const DEFAULT_DIMENSION_OPTIONS: DimensionOption[] = [];

export const DEFAULT_PRODUCT_DIMENSIONS: ProductDimensionConfig = {
  allowCustom: false,
  options: DEFAULT_DIMENSION_OPTIONS,
};

export const dimensionOptionSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  width: z.coerce.number().finite().positive().max(100000),
  height: z.coerce.number().finite().positive().max(100000),
  unit: z.enum(["ft", "mm"]).default("ft"),
  label: z.string().trim().max(80).optional(),
});

export const productDimensionConfigSchema = z.object({
  allowCustom: z.boolean().default(false),
  options: z.array(dimensionOptionSchema).max(30).default([]),
});

export function formatDimensionOptionLabel(
  opt: Pick<DimensionOption, "width" | "height" | "unit" | "label">
): string {
  const custom = opt.label?.trim();
  if (custom) return custom;
  const w = round2(opt.width);
  const h = round2(opt.height);
  return `${w} × ${h} ${opt.unit}`;
}

export function sanitizeDimensionConfig(raw: unknown): ProductDimensionConfig {
  if (!raw || typeof raw !== "object") {
    return {
      allowCustom: false,
      options: [],
    };
  }
  const obj = raw as Record<string, unknown>;
  const rawOptions = Array.isArray(obj.options) ? obj.options : [];
  const seenIds = new Set<string>();
  const options: DimensionOption[] = [];

  rawOptions.forEach((entry, idx) => {
    if (!entry || typeof entry !== "object") return;
    const item = entry as Record<string, unknown>;
    const width = Number(item.width);
    const height = Number(item.height);
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      return;
    }
    const unit: MeasurementUnit = item.unit === "mm" ? "mm" : "ft";
    let id =
      typeof item.id === "string" && item.id.trim()
        ? item.id.trim().slice(0, 80)
        : `dim-${round2(width)}x${round2(height)}-${unit}-${idx + 1}`;
    while (seenIds.has(id)) {
      id = `${id}-${idx + 1}`;
    }
    seenIds.add(id);
    const label =
      typeof item.label === "string" && item.label.trim() ? item.label.trim().slice(0, 80) : undefined;
    options.push({
      id,
      width: round2(width),
      height: round2(height),
      unit,
      ...(label ? { label } : {}),
    });
  });

  // Standard products listed by admin do NOT support customization.
  return { allowCustom: false, options };
}
