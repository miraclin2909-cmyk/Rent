import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { isCollectionUsingFallback } from "@/lib/firestore-prisma";

export async function GET() {
  try {
    await requireAdmin();
    const customers = await prisma.user.findMany({
      where: { role: { name: "CUSTOMER" } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        fullName: true,
        email: true,
        phone: true,
        companyName: true,
        isActive: true,
        createdAt: true,
        bookings: {
          select: {
            id: true,
            bookingType: true,
            status: true,
            payments: {
              where: { status: "PAYMENT_VERIFIED" },
              select: { amount: true },
            },
          },
        },
      },
    });

    return NextResponse.json({
      usingFallback: isCollectionUsingFallback("user"),
      customers: customers.map((c) => ({
        id: c.id,
        fullName: c.fullName,
        email: c.email,
        phone: c.phone,
        companyName: c.companyName,
        isActive: c.isActive,
        createdAt: c.createdAt,
        totalBookings: c.bookings.length,
        buyCount: c.bookings.filter((b) => b.bookingType === "BUY").length,
        rentCount: c.bookings.filter((b) => b.bookingType === "RENT").length,
        verifiedSpend: c.bookings.reduce(
          (sum, b) => sum + b.payments.reduce((ps, p) => ps + Number(p.amount), 0),
          0
        ),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
