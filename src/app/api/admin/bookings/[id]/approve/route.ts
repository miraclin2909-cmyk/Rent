import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApprover } from "@/lib/auth";
import { approveBookingSchema } from "@/lib/validation";
import { calculateRentalAvailability, lockInventoryRow } from "@/lib/inventory";
import { createNotification } from "@/lib/notifications";
import { buildApprovalNotificationCopy } from "@/lib/payment-options";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-utils";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireApprover();
    const { id } = await context.params;
    const body = await request.json();
    const data = approveBookingSchema.parse(body);

    const totalPayable =
      data.subtotal +
      data.taxAmount +
      data.deliveryCharge +
      data.securityDeposit -
      data.discountAmount;

    if (totalPayable < 0) {
      return NextResponse.json(
        { error: "Total payable amount cannot be negative." },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(
      async (tx) => {
        // Lock the booking request row first so concurrent approvals serialize strictly
        await tx.$queryRaw`
          SELECT id FROM booking_requests WHERE id = ${id} FOR UPDATE
        `;

        const booking = await tx.bookingRequest.findUnique({
          where: { id },
          include: { items: true, rentalDetail: true },
        });

        if (!booking) throw new Error("Booking request not found.");
        if (booking.status !== "PENDING_ADMIN_VERIFICATION") {
          throw new Error(
            `Booking cannot be approved from current status (${booking.status}). Only pending requests can be approved.`
          );
        }

        // Row-level lock & inventory verification to prevent concurrent double-allocation
        for (const item of booking.items) {
          const inv = await lockInventoryRow(tx, item.productId);

          if (booking.bookingType === "BUY") {
            if (inv.availableQuantity < item.quantity) {
              throw new Error(
                `Insufficient stock for purchase approval. Available: ${inv.availableQuantity}, requested: ${item.quantity}.`
              );
            }
            await tx.inventory.update({
              where: { id: inv.id },
              data: {
                availableQuantity: { decrement: item.quantity },
                reservedQuantity: { increment: item.quantity },
              },
            });
            await tx.inventoryTransaction.create({
              data: {
                inventoryId: inv.id,
                bookingRequestId: booking.id,
                type: "RESERVE",
                quantityDelta: -item.quantity,
                previousAvailable: inv.availableQuantity,
                newAvailable: inv.availableQuantity - item.quantity,
                notes: `Reserved pending payment for approved purchase ${booking.requestCode}`,
                performedById: admin.userId,
              },
            });
          } else if (booking.bookingType === "RENT" && booking.rentalDetail) {
            const avail = await calculateRentalAvailability(
              tx,
              item.productId,
              booking.rentalDetail.startDate,
              booking.rentalDetail.endDate,
              booking.id
            );
            if (avail.availableForWindow < item.quantity) {
              throw new Error(
                `Cannot approve rental due to conflicting reservations. Available for selected dates (incl. ${avail.bufferDays}d buffer): ${avail.availableForWindow}, requested: ${item.quantity}.`
              );
            }
          }
        }

        const quotation = await tx.quotation.upsert({
          where: { bookingRequestId: booking.id },
          update: {
            subtotal: data.subtotal,
            taxAmount: data.taxAmount,
            deliveryCharge: data.deliveryCharge,
            securityDeposit: data.securityDeposit,
            discountAmount: data.discountAmount,
            totalPayable,
            paymentInstructions: data.paymentInstructions,
            paymentDeadline: new Date(data.paymentDeadline),
            notes: data.notes || null,
            issuedById: admin.userId,
            issuedAt: new Date(),
          },
          create: {
            bookingRequestId: booking.id,
            subtotal: data.subtotal,
            taxAmount: data.taxAmount,
            deliveryCharge: data.deliveryCharge,
            securityDeposit: data.securityDeposit,
            discountAmount: data.discountAmount,
            totalPayable,
            paymentInstructions: data.paymentInstructions,
            paymentDeadline: new Date(data.paymentDeadline),
            notes: data.notes || null,
            issuedById: admin.userId,
          },
        });

        // Create awaiting payment record — DO NOT auto-confirm booking!
        await tx.payment.create({
          data: {
            bookingRequestId: booking.id,
            amount: totalPayable,
            method: "MANUAL_TRANSFER",
            status: "AWAITING_PAYMENT",
          },
        });

        const updatedBooking = await tx.bookingRequest.update({
          where: { id: booking.id },
          data: {
            status: "APPROVED_PAYMENT_PENDING",
            paymentStatus: "AWAITING_PAYMENT",
            approvedAt: new Date(),
            approvedById: admin.userId,
          },
        });

        await tx.bookingStatusHistory.create({
          data: {
            bookingRequestId: booking.id,
            fromStatus: booking.status,
            toStatus: "APPROVED_PAYMENT_PENDING",
            changedById: admin.userId,
            note: `Approved with quotation total ${totalPayable.toFixed(2)}. Awaiting payment submission.`,
          },
        });

        const approvalCopy = buildApprovalNotificationCopy({
          requestCode: booking.requestCode,
          bookingType: booking.bookingType,
          totalPayable,
          note: data.notes || undefined,
        });

        await createNotification(
          {
            userId: booking.userId,
            bookingRequestId: booking.id,
            audience: "CUSTOMER",
            type: "BOOKING_APPROVED",
            title: approvalCopy.title,
            message: approvalCopy.message,
          },
          tx
        );

        await writeAuditLog(
          {
            actorId: admin.userId,
            action: "BOOKING_APPROVED",
            entityType: "BOOKING_REQUEST",
            entityId: booking.id,
            metadata: { requestCode: booking.requestCode, totalPayable, quotationId: quotation.id },
          },
          tx
        );

        return { updatedBooking, quotation };
      },
      { isolationLevel: "ReadCommitted" }
    );

    return NextResponse.json({
      booking: updated.updatedBooking,
      quotation: {
        ...updated.quotation,
        totalPayable: Number(updated.quotation.totalPayable),
      },
      message: "Booking request approved. Awaiting customer payment and verification.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
