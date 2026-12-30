import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-utils";
import {
  computeDailyRentalRateForSize,
  productDimensionConfigSchema,
} from "@/lib/product-dimensions";
import {
  getProductDimensionConfig,
  saveProductDimensionConfig,
} from "@/lib/product-dimensions-server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const product = await prisma.product.findUnique({
      where: { id },
      select: { id: true, slug: true },
    });
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    const dimensionConfig = await getProductDimensionConfig(product.id);
    return NextResponse.json({ dimensionConfig });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await context.params;
    const product = await prisma.product.findUnique({
      where: { id },
      select: { id: true, slug: true, rentPrice: true },
    });
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const body = await request.json();
    const parsed = productDimensionConfigSchema.parse(body);
    const saved = await saveProductDimensionConfig(product.id, {
      allowCustom: false,
      options: parsed.options.map((opt, idx) => ({
        id: opt.id?.trim() || `dim-${opt.width}x${opt.height}-${opt.unit}-${idx + 1}`,
        width: opt.width,
        height: opt.height,
        unit: opt.unit,
        ...(opt.label ? { label: opt.label } : {}),
      })),
    });

    let updatedRentPrice = product.rentPrice !== null ? Number(product.rentPrice) : null;
    if (saved.options.length > 0) {
      updatedRentPrice = computeDailyRentalRateForSize(saved.options[0]);
      await prisma.product.update({
        where: { id: product.id },
        data: {
          rentPrice: updatedRentPrice,
          rentalBasis: "DAILY",
        },
      });
    }

    await writeAuditLog({
      actorId: admin.userId,
      action: "PRODUCT_DIMENSIONS_UPDATED",
      entityType: "PRODUCT",
      entityId: product.id,
      metadata: {
        allowCustom: saved.allowCustom,
        optionsCount: saved.options.length,
        rentPrice: updatedRentPrice,
      },
    });

    revalidatePath("/");
    revalidatePath("/products");
    if (product.slug) revalidatePath(`/products/${product.slug}`);
    revalidatePath("/admin/products");

    return NextResponse.json({ dimensionConfig: saved, rentPrice: updatedRentPrice });
  } catch (error) {
    return handleApiError(error);
  }
}
