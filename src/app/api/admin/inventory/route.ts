import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  try {
    await requireAdmin();
    const [inventory, transactions] = await Promise.all([
      prisma.inventory.findMany({
        orderBy: { updatedAt: "desc" },
        include: {
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              buyEnabled: true,
              rentEnabled: true,
              prepBufferDays: true,
              category: { select: { name: true } },
              images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
            },
          },
        },
      }),
      prisma.inventoryTransaction.findMany({
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          inventory: {
            select: { product: { select: { sku: true, name: true } } },
          },
          bookingRequest: { select: { requestCode: true } },
          performedBy: { select: { fullName: true } },
        },
      }),
    ]);

    return NextResponse.json({ inventory, transactions });
  } catch (error) {
    return handleApiError(error);
  }
}
