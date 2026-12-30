import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { AuthError, getAdminSession, getSession, isAdminRole } from "@/lib/auth";
import { filterVisiblePayments } from "@/lib/payment-options";
import { handleApiError } from "@/lib/api-utils";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const [customerSession, adminSession] = await Promise.all([
      getSession().catch(() => null),
      getAdminSession().catch(() => null),
    ]);
    if (!customerSession && !adminSession) {
      throw new AuthError("Authentication required", 401);
    }
    const { id } = await context.params;

    const booking = await prisma.bookingRequest.findFirst({
      where: {
        OR: [{ id }, { requestCode: id }],
      },
      include: {
        user: { select: { id: true, fullName: true, email: true, phone: true, companyName: true } },
        items: {
          include: {
            product: {
              include: {
                category: true,
                images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 2 },
                inventory: true,
              },
            },
          },
        },
        rentalDetail: true,
        quotation: true,
        payments: {
          orderBy: { createdAt: "desc" },
          include: { proofs: true, verifiedBy: { select: { fullName: true } } },
        },
        shipment: true,
        statusHistory: {
          orderBy: { createdAt: "asc" },
          include: { changedBy: { select: { fullName: true, role: { select: { name: true } } } } },
        },
      },
    });

    if (!booking) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }

    // Strict ownership enforcement: customers can only access their own records
    const isAuthorized = Boolean(
      (adminSession && isAdminRole(adminSession.role)) ||
        (customerSession &&
          (isAdminRole(customerSession.role) || booking.userId === customerSession.userId))
    );
    if (!isAuthorized) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    return NextResponse.json({
      booking: {
        ...booking,
        items: booking.items.map((item) => ({
          ...item,
          unitPrice: item.unitPrice ? Number(item.unitPrice) : null,
          securityDeposit: item.securityDeposit ? Number(item.securityDeposit) : null,
          lineTotal: item.lineTotal ? Number(item.lineTotal) : null,
          product: {
            ...item.product,
            buyPrice: item.product.buyPrice ? Number(item.product.buyPrice) : null,
            rentPrice: item.product.rentPrice ? Number(item.product.rentPrice) : null,
            securityDeposit: item.product.securityDeposit
              ? Number(item.product.securityDeposit)
              : null,
          },
        })),
        quotation: booking.quotation
          ? {
              ...booking.quotation,
              subtotal: Number(booking.quotation.subtotal),
              taxAmount: Number(booking.quotation.taxAmount),
              deliveryCharge: Number(booking.quotation.deliveryCharge),
              securityDeposit: Number(booking.quotation.securityDeposit),
              discountAmount: Number(booking.quotation.discountAmount),
              totalPayable: Number(booking.quotation.totalPayable),
            }
          : null,
        payments: filterVisiblePayments(booking.payments).map((p) => ({
          ...p,
          amount: Number(p.amount),
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
