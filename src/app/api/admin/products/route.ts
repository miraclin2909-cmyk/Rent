import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { productSchema } from "@/lib/validation";
import { slugify } from "@/lib/format";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-utils";
import {
  computeDailyRentalRateForSize,
  productDimensionConfigSchema,
} from "@/lib/product-dimensions";
import { saveProductDimensionConfig } from "@/lib/product-dimensions-server";

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() || "";

    const products = await prisma.product.findMany({
      where: q
        ? {
            OR: [
              { sku: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
              { category: { name: { contains: q, mode: "insensitive" } } },
            ],
          }
        : undefined,
      orderBy: { createdAt: "desc" },
      include: {
        category: true,
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
        features: { orderBy: { sortOrder: "asc" } },
        inventory: true,
      },
    });

    return NextResponse.json({
      products: products.map((p) => ({
        ...p,
        buyPrice: p.buyPrice ? Number(p.buyPrice) : null,
        rentPrice: p.rentPrice ? Number(p.rentPrice) : null,
        securityDeposit: p.securityDeposit ? Number(p.securityDeposit) : null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const admin = await requireAdmin();
    const body = await request.json();
    const data = productSchema.parse(body);

    const baseSlug = slugify(`${data.sku}-${data.name}`);
    const slug = `${baseSlug}-${Date.now().toString(36).slice(-4)}`;

    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          sku: data.sku.toUpperCase(),
          name: data.name,
          slug,
          shortDescription: data.shortDescription,
          description: data.description,
          categoryId: data.categoryId,
          buyPrice: data.buyPrice ?? null,
          rentPrice: data.rentPrice ?? null,
          rentalBasis: data.rentalBasis,
          minRentalQty: data.minRentalQty,
          maxRentalQty: data.maxRentalQty,
          securityDeposit: data.securityDeposit ?? null,
          prepBufferDays: data.prepBufferDays,
          condition: data.condition,
          buyEnabled: data.buyEnabled,
          rentEnabled: data.rentEnabled,
          isFeatured: data.isFeatured,
          isActive: data.isActive,
          rentalConditions: data.rentalConditions || null,
          termsConditions: data.termsConditions || null,
          technicalSpecs: (data.technicalSpecs as Prisma.InputJsonValue | undefined) ?? [
            { label: "Specification 01", value: "<FEATURES>" },
          ],
          images: {
            create:
              data.images && data.images.length > 0
                ? data.images.map((img, idx) => ({
                    url: img.url,
                    altText: img.altText || data.name,
                    isPrimary: img.isPrimary ?? idx === 0,
                    sortOrder: idx,
                  }))
                : [
                    {
                      url: "/images/product-1.jpg",
                      altText: data.name,
                      isPrimary: true,
                      sortOrder: 0,
                    },
                  ],
          },
          features: {
            create:
              data.features && data.features.length > 0
                ? data.features.map((f, idx) => ({
                    iconName: f.iconName || "CheckCircle2",
                    title: f.title,
                    description: f.description || null,
                    sortOrder: idx,
                  }))
                : [
                    {
                      iconName: "CheckCircle2",
                      title: "<FEATURES>",
                      description: "<PRODUCT_DESCRIPTION>",
                      sortOrder: 0,
                    },
                  ],
          },
          inventory: {
            create: {
              totalQuantity: data.totalStock,
              availableQuantity: data.totalStock,
              reservedQuantity: 0,
              rentedQuantity: 0,
              soldQuantity: 0,
              damagedQuantity: 0,
              reorderThreshold: data.reorderThreshold,
            },
          },
        },
        include: { inventory: true, images: true, features: true, category: true },
      });

      if (data.totalStock > 0 && created.inventory) {
        await tx.inventoryTransaction.create({
          data: {
            inventoryId: created.inventory.id,
            type: "RESTOCK",
            quantityDelta: data.totalStock,
            previousAvailable: 0,
            newAvailable: data.totalStock,
            notes: "Initial stock on product creation",
            performedById: admin.userId,
          },
        });
      }

      await writeAuditLog(
        {
          actorId: admin.userId,
          action: "PRODUCT_CREATED",
          entityType: "PRODUCT",
          entityId: created.id,
          metadata: { sku: created.sku, name: created.name, totalStock: data.totalStock },
        },
        tx
      );

      return created;
    });

    let dimensionConfig = undefined;
    let finalProduct = product;
    if (body && typeof body === "object" && "dimensionConfig" in body && body.dimensionConfig) {
      const parsedDims = productDimensionConfigSchema.parse(body.dimensionConfig);
      dimensionConfig = await saveProductDimensionConfig(product.id, {
        allowCustom: false,
        options: parsedDims.options.map((opt, idx) => ({
          id: opt.id?.trim() || `dim-${opt.width}x${opt.height}-${opt.unit}-${idx + 1}`,
          width: opt.width,
          height: opt.height,
          unit: opt.unit,
          ...(opt.label ? { label: opt.label } : {}),
        })),
      });
      if (dimensionConfig.options.length > 0) {
        const autoRent = computeDailyRentalRateForSize(dimensionConfig.options[0]);
        const updatedPrice = await prisma.product.update({
          where: { id: product.id },
          data: { rentPrice: autoRent, rentalBasis: "DAILY" },
          include: { inventory: true, images: true, features: true, category: true },
        });
        finalProduct = updatedPrice;
      }
    }

    return NextResponse.json(
      { product: { ...finalProduct, ...(dimensionConfig ? { dimensionConfig } : {}) } },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
