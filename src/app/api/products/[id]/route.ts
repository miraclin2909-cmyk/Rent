import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-utils";
import { getProductDimensionConfig } from "@/lib/product-dimensions-server";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const product = await prisma.product.findFirst({
      where: {
        isActive: true,
        OR: [{ id }, { slug: id }],
      },
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
        features: { orderBy: { sortOrder: "asc" } },
        inventory: {
          select: {
            totalQuantity: true,
            availableQuantity: true,
            reservedQuantity: true,
            rentedQuantity: true,
            reorderThreshold: true,
          },
        },
      },
    });

    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const dimensionConfig = await getProductDimensionConfig(product.id);

    return NextResponse.json({
      product: {
        ...product,
        buyPrice: product.buyPrice ? Number(product.buyPrice) : null,
        rentPrice: product.rentPrice ? Number(product.rentPrice) : null,
        securityDeposit: product.securityDeposit ? Number(product.securityDeposit) : null,
        dimensionConfig,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
