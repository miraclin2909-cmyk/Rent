import { NextResponse } from "next/server";
import { BookingStatus, Prisma, type BookingType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

const VALID_BOOKING_STATUSES = new Set<string>(Object.values(BookingStatus));

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status")?.trim() || "";
    const bookingType = searchParams.get("type")?.trim().toUpperCase() || "";
    const q = searchParams.get("q")?.trim() || "";
    const view = searchParams.get("view")?.trim() || "";

    const where: Prisma.BookingRequestWhereInput = {};

    if (view === "approved") {
      where.status = {
        in: [
          "APPROVED_PAYMENT_PENDING",
          "PAYMENT_SUBMITTED",
          "PAYMENT_UNDER_VERIFICATION",
          "CONFIRMED",
          "PROCESSING",
          "SHIPPED",
          "DELIVERED",
          "RENTAL_ACTIVE",
        ],
      };
    } else if (status) {
      if (!VALID_BOOKING_STATUSES.has(status)) {
        return NextResponse.json({ bookings: [] });
      }
      where.status = status as BookingStatus;
    }

    if (bookingType === "BUY" || bookingType === "RENT") {
      where.bookingType = bookingType as BookingType;
    }

    if (q) {
      where.OR = [
        { requestCode: { contains: q, mode: "insensitive" } },
        { customerName: { contains: q, mode: "insensitive" } },
        { customerEmail: { contains: q, mode: "insensitive" } },
        {
          items: {
            some: {
              product: {
                OR: [
                  { sku: { contains: q, mode: "insensitive" } },
                  { name: { contains: q, mode: "insensitive" } },
                ],
              },
            },
          },
        },
      ];
    }

    const bookings = await prisma.bookingRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                sku: true,
                name: true,
                images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
              },
            },
          },
        },
        rentalDetail: true,
        quotation: { select: { totalPayable: true } },
        payments: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } },
      },
    });

    return NextResponse.json({
      bookings: bookings.map((b) => ({
        ...b,
        quotation: b.quotation ? { totalPayable: Number(b.quotation.totalPayable) } : null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
