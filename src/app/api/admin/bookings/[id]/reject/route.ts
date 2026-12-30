import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApprover } from "@/lib/auth";
import { rejectBookingSchema } from "@/lib/validation";
import { lockInventoryRow } from "@/lib/inventory";
import { createNotification } from "@/lib/notifications";
import { buildRejectionNotificationCopy } from "@/lib/payment-options";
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
    const data = rejectBookingSchema.parse(body);

    const rejected = await prisma.$transaction(async (tx) => {
      const booking = await tx.bookingRequest.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!booking) throw new Error("Booking request not found.");

      if (!["PENDING_ADMIN_VERIFICATION", "APPROVED_PAYMENT_PENDING"].includes(booking.status)) {
        throw new Error(`Cannot reject booking from status (${booking.status}).`);
      }

      if (booking.bookingType === "BUY" && booking.status === "APPROVED_PAYMENT_PENDING") {
        for (const item of booking.items) {
          const inv = await lockInventoryRow(tx, item.productId);
          const releaseQty = Math.min(inv.reservedQuantity, item.quantity);
          if (releaseQty > 0) {
            await tx.inventory.update({
              where: { id: inv.id },
              data: {
                reservedQuantity: { decrement: releaseQty },
                availableQuantity: { increment: releaseQty },
              },
            });
            await tx.inventoryTransaction.create({
              data: {
                inventoryId: inv.id,
                bookingRequestId: booking.id,
                type: "RELEASE",
                quantityDelta: releaseQty,
                previousAvailable: inv.availableQuantity,
                newAvailable: inv.availableQuantity + releaseQty,
                notes: `Released reservation on rejection of ${booking.requestCode}`,
                performedById: admin.userId,
              },
            });
          }
        }
      }

      const updated = await tx.bookingRequest.update({
        where: { id: booking.id },
        data: {
          status: "REJECTED",
          rejectionReason: data.reason,
        },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingRequestId: booking.id,
          fromStatus: booking.status,
          toStatus: "REJECTED",
          changedById: admin.userId,
          note: `Rejected: ${data.reason}`,
        },
      });

      const rejectCopy = buildRejectionNotificationCopy({
        requestCode: booking.requestCode,
        bookingType: booking.bookingType,
        reason: data.reason,
      });

      await createNotification(
        {
          userId: booking.userId,
          bookingRequestId: booking.id,
          audience: "CUSTOMER",
          type: "BOOKING_REJECTED",
          title: rejectCopy.title,
          message: rejectCopy.message,
        },
        tx
      );

      await writeAuditLog(
        {
          actorId: admin.userId,
          action: "BOOKING_REJECTED",
          entityType: "BOOKING_REQUEST",
          entityId: booking.id,
          metadata: { reason: data.reason },
        },
        tx
      );

      return updated;
    });

    return NextResponse.json({ booking: rejected });
  } catch (error) {
    return handleApiError(error);
  }
}
