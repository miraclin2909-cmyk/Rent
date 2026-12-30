import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { lockInventoryRow } from "@/lib/inventory";
import { notifyAllAdmins } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-utils";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth();
    const { id } = await context.params;

    const updated = await prisma.$transaction(async (tx) => {
      const booking = await tx.bookingRequest.findUnique({
        where: { id },
        include: { items: true },
      });

      if (!booking) throw new Error("Booking not found.");
      if (booking.userId !== session.userId) {
        throw new Error("Unauthorized to cancel this booking.");
      }

      if (
        !["PENDING_ADMIN_VERIFICATION", "APPROVED_PAYMENT_PENDING"].includes(booking.status)
      ) {
        throw new Error("Only pending or awaiting-payment requests can be cancelled.");
      }

      // Release reserved stock if a BUY booking had already been approved
      if (booking.bookingType === "BUY" && booking.status === "APPROVED_PAYMENT_PENDING") {
        for (const item of booking.items) {
          const inv = await lockInventoryRow(tx, item.productId);
          const releaseQty = Math.min(inv.reservedQuantity, item.quantity);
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
              notes: `Released reservation on customer cancellation of ${booking.requestCode}`,
              performedById: session.userId,
            },
          });
        }
      }

      const cancelled = await tx.bookingRequest.update({
        where: { id: booking.id },
        data: { status: "CANCELLED" },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingRequestId: booking.id,
          fromStatus: booking.status,
          toStatus: "CANCELLED",
          changedById: session.userId,
          note: "Cancelled by customer",
        },
      });

      await notifyAllAdmins(
        {
          bookingRequestId: booking.id,
          type: "BOOKING_CANCELLED",
          title: "Booking Request Cancelled",
          message: `${booking.customerName} cancelled request ${booking.requestCode}.`,
        },
        tx
      );

      await writeAuditLog(
        {
          actorId: session.userId,
          action: "BOOKING_CANCELLED_BY_CUSTOMER",
          entityType: "BOOKING_REQUEST",
          entityId: booking.id,
        },
        tx
      );

      return cancelled;
    });

    return NextResponse.json({ booking: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
