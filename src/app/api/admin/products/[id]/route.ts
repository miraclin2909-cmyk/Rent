import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { productSchema } from "@/lib/validation";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-utils";
import {
  computeDailyRentalRateForSize,
  productDimensionConfigSchema,
} from "@/lib/product-dimensions";
import {
  getProductDimensionConfig,
  removeProductDimensionConfig,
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
      include: {
        category: true,
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
        features: { orderBy: { sortOrder: "asc" } },
        inventory: true,
      },
    });
    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }
    const dimensionConfig = await getProductDimensionConfig(product.id);
    return NextResponse.json({
      product: {
        ...product,
        buyPrice: product.buyPrice !== null ? Number(product.buyPrice) : null,
        rentPrice: product.rentPrice !== null ? Number(product.rentPrice) : null,
        securityDeposit: product.securityDeposit !== null ? Number(product.securityDeposit) : null,
        dimensionConfig,
      },
    });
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
    const body = await request.json();

    // Support partial quick toggles (isActive / isFeatured) or full product edit
    if (body && typeof body === "object" && Object.keys(body).length <= 2 && ("isActive" in body || "isFeatured" in body)) {
      const updated = await prisma.product.update({
        where: { id },
        data: {
          ...(typeof body.isActive === "boolean" ? { isActive: body.isActive } : {}),
          ...(typeof body.isFeatured === "boolean" ? { isFeatured: body.isFeatured } : {}),
        },
      });
      await writeAuditLog({
        actorId: admin.userId,
        action: "PRODUCT_TOGGLED",
        entityType: "PRODUCT",
        entityId: id,
        metadata: body,
      });
      revalidatePath("/");
      revalidatePath("/products");
      if (updated.slug) revalidatePath(`/products/${updated.slug}`);
      revalidatePath("/admin/products");
      revalidatePath("/admin/inventory");
      return NextResponse.json({ product: updated });
    }

    const rawBody = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const has = (k: string) => Object.prototype.hasOwnProperty.call(rawBody, k);
    const data = productSchema.partial().parse(rawBody);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.product.findUnique({ where: { id }, include: { inventory: true } });
      if (!existing) throw new Error("Product not found.");

      const prod = await tx.product.update({
        where: { id },
        data: {
          ...(has("sku") && data.sku ? { sku: data.sku.toUpperCase() } : {}),
          ...(has("name") && data.name ? { name: data.name } : {}),
          ...(has("shortDescription") && data.shortDescription ? { shortDescription: data.shortDescription } : {}),
          ...(has("description") && data.description ? { description: data.description } : {}),
          ...(has("categoryId") && data.categoryId ? { categoryId: data.categoryId } : {}),
          ...(has("buyPrice") && data.buyPrice !== undefined ? { buyPrice: data.buyPrice } : {}),
          ...(has("rentPrice") && data.rentPrice !== undefined ? { rentPrice: data.rentPrice } : {}),
          ...(has("rentalBasis") && data.rentalBasis ? { rentalBasis: data.rentalBasis } : {}),
          ...(has("minRentalQty") && data.minRentalQty !== undefined ? { minRentalQty: data.minRentalQty } : {}),
          ...(has("maxRentalQty") && data.maxRentalQty !== undefined ? { maxRentalQty: data.maxRentalQty } : {}),
          ...(has("securityDeposit") && data.securityDeposit !== undefined ? { securityDeposit: data.securityDeposit } : {}),
          ...(has("prepBufferDays") && data.prepBufferDays !== undefined ? { prepBufferDays: data.prepBufferDays } : {}),
          ...(has("condition") && data.condition ? { condition: data.condition } : {}),
          ...(has("buyEnabled") && data.buyEnabled !== undefined ? { buyEnabled: data.buyEnabled } : {}),
          ...(has("rentEnabled") && data.rentEnabled !== undefined ? { rentEnabled: data.rentEnabled } : {}),
          ...(has("isFeatured") && data.isFeatured !== undefined ? { isFeatured: data.isFeatured } : {}),
          ...(has("isActive") && data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(has("rentalConditions") && data.rentalConditions !== undefined ? { rentalConditions: data.rentalConditions || null } : {}),
          ...(has("termsConditions") && data.termsConditions !== undefined ? { termsConditions: data.termsConditions || null } : {}),
          ...(has("technicalSpecs") && data.technicalSpecs !== undefined
            ? { technicalSpecs: data.technicalSpecs as Prisma.InputJsonValue }
            : {}),
        },
      });

      if (data.images) {
        await tx.productImage.deleteMany({ where: { productId: id } });
        if (data.images.length > 0) {
          await tx.productImage.createMany({
            data: data.images.map((img, idx) => ({
              productId: id,
              url: img.url,
              altText: img.altText || prod.name,
              isPrimary: img.isPrimary ?? idx === 0,
              sortOrder: idx,
            })),
          });
        }
      }

      if (data.features) {
        await tx.productFeature.deleteMany({ where: { productId: id } });
        if (data.features.length > 0) {
          await tx.productFeature.createMany({
            data: data.features.map((f, idx) => ({
              productId: id,
              iconName: f.iconName || "CheckCircle2",
              title: f.title,
              description: f.description || null,
              sortOrder: idx,
            })),
          });
        }
      }

      if (data.reorderThreshold !== undefined && existing.inventory) {
        await tx.inventory.update({
          where: { id: existing.inventory.id },
          data: { reorderThreshold: data.reorderThreshold },
        });
      }

      await writeAuditLog(
        {
          actorId: admin.userId,
          action: "PRODUCT_UPDATED",
          entityType: "PRODUCT",
          entityId: id,
        },
        tx
      );

      return tx.product.findUnique({
        where: { id },
        include: { category: true, images: true, features: true, inventory: true },
      });
    });

    let savedDimensionConfig = undefined;
    let finalUpdated = updated;
    if (body && typeof body === "object" && "dimensionConfig" in body && body.dimensionConfig) {
      const parsedDims = productDimensionConfigSchema.parse(body.dimensionConfig);
      savedDimensionConfig = await saveProductDimensionConfig(id, {
        allowCustom: false,
        options: parsedDims.options.map((opt, idx) => ({
          id: opt.id?.trim() || `dim-${opt.width}x${opt.height}-${opt.unit}-${idx + 1}`,
          width: opt.width,
          height: opt.height,
          unit: opt.unit,
          ...(opt.label ? { label: opt.label } : {}),
        })),
      });
      if (savedDimensionConfig.options.length > 0) {
        const autoRent = computeDailyRentalRateForSize(savedDimensionConfig.options[0]);
        finalUpdated = await prisma.product.update({
          where: { id },
          data: { rentPrice: autoRent, rentalBasis: "DAILY" },
          include: { category: true, images: true, features: true, inventory: true },
        });
      }
    } else {
      savedDimensionConfig = await getProductDimensionConfig(id);
    }

    revalidatePath("/");
    revalidatePath("/products");
    if (finalUpdated?.slug) revalidatePath(`/products/${finalUpdated.slug}`);
    revalidatePath("/admin/products");

    return NextResponse.json({
      product: finalUpdated
        ? {
            ...finalUpdated,
            buyPrice: finalUpdated.buyPrice !== null ? Number(finalUpdated.buyPrice) : null,
            rentPrice: finalUpdated.rentPrice !== null ? Number(finalUpdated.rentPrice) : null,
            securityDeposit:
              finalUpdated.securityDeposit !== null ? Number(finalUpdated.securityDeposit) : null,
            dimensionConfig: savedDimensionConfig,
          }
        : null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await context.params;

    const existing = await prisma.product.findUnique({
      where: { id },
      select: { id: true, sku: true, name: true, slug: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      // Remove dependent child records so permanent deletion works cleanly on both Firestore and SQL
      const inv = await tx.inventory.findUnique({ where: { productId: id } });
      if (inv) {
        await tx.inventoryTransaction.deleteMany({ where: { inventoryId: inv.id } });
        await tx.inventory.delete({ where: { id: inv.id } });
      }
      await tx.cartItemRecord.deleteMany({ where: { productId: id } });
      await tx.bookingItem.deleteMany({ where: { productId: id } });
      await tx.productImage.deleteMany({ where: { productId: id } });
      await tx.productFeature.deleteMany({ where: { productId: id } });
      await tx.product.delete({ where: { id } });

      await writeAuditLog(
        {
          actorId: admin.userId,
          action: "PRODUCT_DELETED",
          entityType: "PRODUCT",
          entityId: id,
          metadata: { sku: existing.sku, name: existing.name },
        },
        tx
      );
    });

    await removeProductDimensionConfig(id);

    revalidatePath("/");
    revalidatePath("/products");
    if (existing.slug) revalidatePath(`/products/${existing.slug}`);
    revalidatePath("/admin/products");
    revalidatePath("/admin/inventory");

    return NextResponse.json({
      deleted: true,
      message: "Product permanently deleted.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
