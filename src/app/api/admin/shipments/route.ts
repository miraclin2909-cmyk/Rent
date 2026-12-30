import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  try {
    await requireAdmin();
    const shipments = await prisma.shipment.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        bookingRequest: {
          select: {
            id: true,
            requestCode: true,
            bookingType: true,
            status: true,
            customerName: true,
            city: true,
            state: true,
            items: {
              include: { product: { select: { sku: true, name: true } } },
            },
            rentalDetail: true,
          },
        },
        updatedBy: { select: { fullName: true } },
      },
    });
    return NextResponse.json({ shipments });
  } catch (error) {
    return handleApiError(error);
  }
}
