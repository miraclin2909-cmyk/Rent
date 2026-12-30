import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  DEFAULT_DIMENSION_OPTIONS,
  DEFAULT_PRODUCT_DIMENSIONS,
  PRODUCT_DIMENSIONS_SETTING_KEY,
  sanitizeDimensionConfig,
  type ProductDimensionConfig,
} from "@/lib/product-dimensions";

export async function getAllProductDimensionConfigs(): Promise<Record<string, ProductDimensionConfig>> {
  try {
    const row = await prisma.siteSetting.findUnique({
      where: { key: PRODUCT_DIMENSIONS_SETTING_KEY },
    });
    if (!row || !row.value || typeof row.value !== "object") return {};
    const map = row.value as Record<string, unknown>;
    const result: Record<string, ProductDimensionConfig> = {};
    for (const [productId, rawCfg] of Object.entries(map)) {
      if (productId && rawCfg && typeof rawCfg === "object") {
        result[productId] = sanitizeDimensionConfig(rawCfg);
      }
    }
    return result;
  } catch {
    return {};
  }
}

export async function getProductDimensionConfig(productId: string): Promise<ProductDimensionConfig> {
  const all = await getAllProductDimensionConfigs();
  return (
    all[productId] ?? {
      allowCustom: DEFAULT_PRODUCT_DIMENSIONS.allowCustom,
      options: DEFAULT_DIMENSION_OPTIONS.map((o) => ({ ...o })),
    }
  );
}

export async function saveProductDimensionConfig(
  productId: string,
  config: ProductDimensionConfig
): Promise<ProductDimensionConfig> {
  const clean = sanitizeDimensionConfig(config);
  const existingRow = await prisma.siteSetting.findUnique({
    where: { key: PRODUCT_DIMENSIONS_SETTING_KEY },
  });
  const currentMap =
    existingRow && existingRow.value && typeof existingRow.value === "object"
      ? { ...(existingRow.value as Record<string, unknown>) }
      : {};
  currentMap[productId] = clean;

  await prisma.siteSetting.upsert({
    where: { key: PRODUCT_DIMENSIONS_SETTING_KEY },
    update: { value: currentMap as unknown as Prisma.InputJsonValue },
    create: {
      key: PRODUCT_DIMENSIONS_SETTING_KEY,
      value: currentMap as unknown as Prisma.InputJsonValue,
    },
  });

  return clean;
}

export async function removeProductDimensionConfig(productId: string): Promise<void> {
  try {
    const existingRow = await prisma.siteSetting.findUnique({
      where: { key: PRODUCT_DIMENSIONS_SETTING_KEY },
    });
    if (!existingRow || !existingRow.value || typeof existingRow.value !== "object") return;
    const currentMap = { ...(existingRow.value as Record<string, unknown>) };
    if (!(productId in currentMap)) return;
    delete currentMap[productId];
    await prisma.siteSetting.upsert({
      where: { key: PRODUCT_DIMENSIONS_SETTING_KEY },
      update: { value: currentMap as unknown as Prisma.InputJsonValue },
      create: {
        key: PRODUCT_DIMENSIONS_SETTING_KEY,
        value: currentMap as unknown as Prisma.InputJsonValue,
      },
    });
  } catch {
    // Best-effort cleanup
  }
}
