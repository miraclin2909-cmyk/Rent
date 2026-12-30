import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { calculateRentalAvailability } from "@/lib/inventory";
import { handleApiError } from "@/lib/api-utils";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;

    const booking = await prisma.bookingRequest.findFirst({
      where: { OR: [{ id }, { requestCode: id }] },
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
      return NextResponse.json({ error: "Booking request not found." }, { status: 404 });
    }

    // Calculate live availability & potential date-window conflicts for admin review
    const availabilityChecks = await Promise.all(
      booking.items.map(async (item) => {
        if (booking.bookingType === "RENT" && booking.rentalDetail) {
          const check = await prisma.$transaction((tx) =>
            calculateRentalAvailability(
              tx,
              item.productId,
              booking.rentalDetail!.startDate,
              booking.rentalDetail!.endDate,
              booking.id
            )
          );
          return {
            productId: item.productId,
            requestedQuantity: item.quantity,
            sufficient: check.availableForWindow >= item.quantity,
            mode: "RENT" as const,
            ...check,
          };
        }

        const inv = item.product.inventory;
        const available = inv?.availableQuantity ?? 0;
        return {
          productId: item.productId,
          requestedQuantity: item.quantity,
          sufficient: available >= item.quantity,
          mode: "BUY" as const,
          availableForWindow: available,
          sellableFleetCapacity: inv?.totalQuantity ?? 0,
          overlappingCommittedQty: inv?.reservedQuantity ?? 0,
          bufferDays: 0,
          conflicts: [],
        };
      })
    );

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
        payments: booking.payments.map((p) => ({
          ...p,
          amount: Number(p.amount),
        })),
      },
      availabilityChecks,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
