import { NextResponse } from "next/server";
import { z } from "zod";
import { addHours } from "date-fns";
import type { BookingStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireApprover } from "@/lib/auth";
import { calculateRentalAvailability, lockInventoryRow } from "@/lib/inventory";
import { createNotification } from "@/lib/notifications";
import {
  buildApprovalNotificationCopy,
  buildRejectionNotificationCopy,
} from "@/lib/payment-options";
import { writeAuditLog } from "@/lib/audit";
import { BOOKING_STATUS_META } from "@/lib/format";
import { getSetting, DEFAULT_PAYMENT_SETTINGS, type PaymentSettings } from "@/lib/settings";
import { parseFlexibleBody, safeInternalRedirect } from "@/lib/cart-server";
import { handleApiError } from "@/lib/api-utils";

const statusUpdateSchema = z.object({
  status: z.enum([
    "PENDING_ADMIN_VERIFICATION",
    "APPROVED_PAYMENT_PENDING",
    "REJECTED",
    "PAYMENT_SUBMITTED",
    "PAYMENT_UNDER_VERIFICATION",
    "CONFIRMED",
    "PROCESSING",
    "SHIPPED",
    "DELIVERED",
    "RENTAL_ACTIVE",
    "RETURNED",
    "COMPLETED",
    "CANCELLED",
  ]),
  note: z.string().trim().max(1000).optional(),
});

async function applyBookingStatusChange(
  adminUserId: string,
  id: string,
  data: z.infer<typeof statusUpdateSchema>
) {
  const paymentSettings = await getSetting<PaymentSettings>("payment", DEFAULT_PAYMENT_SETTINGS);

  const updated = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM booking_requests WHERE id = ${id} FOR UPDATE`;

    const booking = await tx.bookingRequest.findUnique({
      where: { id },
      include: { items: true, rentalDetail: true, quotation: true },
    });

    if (!booking) throw new Error("Booking request not found.");

    const prevStatus = booking.status;
    const nextStatus = data.status as BookingStatus;
    let resolvedTotalPayable = booking.quotation ? Number(booking.quotation.totalPayable) : 0;

    if (prevStatus === nextStatus) {
      return booking;
    }

    // Guard inventory transitions cleanly (including re-accepting a previously rejected request)
    if (
      nextStatus === "APPROVED_PAYMENT_PENDING" &&
      (prevStatus === "PENDING_ADMIN_VERIFICATION" || prevStatus === "REJECTED")
    ) {
      for (const item of booking.items) {
        const inv = await lockInventoryRow(tx, item.productId);
        if (booking.bookingType === "BUY") {
            if (inv.availableQuantity < item.quantity) {
              throw new Error(
                `Insufficient stock to approve. Available: ${inv.availableQuantity}, requested: ${item.quantity}.`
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
                notes: `Reserved via inline status update on ${booking.requestCode}`,
                performedById: adminUserId,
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
                `Cannot approve rental due to date conflict. Available: ${avail.availableForWindow}, requested: ${item.quantity}.`
              );
            }
          }
        }

        // Auto-issue baseline quotation if none exists yet so customer sees payment instructions immediately
        if (!booking.quotation) {
          const subtotal = booking.items.reduce(
            (sum, i) => sum + (i.lineTotal ? Number(i.lineTotal) : 0),
            0
          );
          const securityDeposit = booking.items.reduce(
            (sum, i) => sum + (i.securityDeposit ? Number(i.securityDeposit) : 0),
            0
          );
          const taxAmount = Math.round(subtotal * (paymentSettings.defaultTaxRatePercent / 100));
          const totalPayable = subtotal + taxAmount + securityDeposit;
          resolvedTotalPayable = totalPayable;

          await tx.quotation.create({
            data: {
              bookingRequestId: booking.id,
              subtotal,
              taxAmount,
              deliveryCharge: 0,
              securityDeposit,
              discountAmount: 0,
              totalPayable,
              paymentInstructions: paymentSettings.defaultInstructions,
              paymentDeadline: addHours(new Date(), paymentSettings.defaultDeadlineHours),
              issuedById: adminUserId,
            },
          });

          await tx.payment.create({
            data: {
              bookingRequestId: booking.id,
              amount: totalPayable,
              method: "MANUAL_TRANSFER",
              status: "AWAITING_PAYMENT",
            },
          });
        }
      }

      // Release held BUY reservation if rejecting/cancelling from awaiting payment
      if (
        (nextStatus === "REJECTED" || nextStatus === "CANCELLED") &&
        booking.bookingType === "BUY" &&
        prevStatus === "APPROVED_PAYMENT_PENDING"
      ) {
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
                notes: `Released reservation on inline status change to ${nextStatus}`,
                performedById: adminUserId,
              },
            });
          }
        }
      }

      // Release RENT units back to available when marking RETURNED or COMPLETED
      if (
        booking.bookingType === "RENT" &&
        (nextStatus === "RETURNED" || nextStatus === "COMPLETED") &&
        booking.rentalDetail &&
        !["RETURNED", "INSPECTION_COMPLETED", "CLOSED"].includes(booking.rentalDetail.rentalStatus)
      ) {
        await tx.rentalDetail.update({
          where: { id: booking.rentalDetail.id },
          data: {
            rentalStatus: nextStatus === "COMPLETED" ? "CLOSED" : "RETURNED",
            returnDate: new Date(),
          },
        });
        for (const item of booking.items) {
          const inv = await lockInventoryRow(tx, item.productId);
          const retQty = Math.min(inv.rentedQuantity, item.quantity);
          if (retQty > 0) {
            await tx.inventory.update({
              where: { id: inv.id },
              data: {
                rentedQuantity: { decrement: retQty },
                availableQuantity: { increment: retQty },
              },
            });
            await tx.inventoryTransaction.create({
              data: {
                inventoryId: inv.id,
                bookingRequestId: booking.id,
                type: "RENT_RETURN",
                quantityDelta: retQty,
                previousAvailable: inv.availableQuantity,
                newAvailable: inv.availableQuantity + retQty,
                notes: `Rental unit returned via inline status update on ${booking.requestCode}`,
                performedById: adminUserId,
              },
            });
          }
        }
      }

      const nextPaymentStatus =
        nextStatus === "APPROVED_PAYMENT_PENDING" && booking.paymentStatus === "NOT_INITIATED"
          ? "AWAITING_PAYMENT"
          : nextStatus === "CONFIRMED" &&
            booking.paymentStatus !== "PAYMENT_VERIFIED"
          ? "PAYMENT_VERIFIED"
          : booking.paymentStatus;

      const saved = await tx.bookingRequest.update({
        where: { id: booking.id },
        data: {
          status: nextStatus,
          paymentStatus: nextPaymentStatus,
          ...(nextStatus === "APPROVED_PAYMENT_PENDING" && !booking.approvedAt
            ? { approvedAt: new Date(), approvedById: adminUserId }
            : {}),
          ...(nextStatus === "CONFIRMED" && !booking.confirmedAt
            ? { confirmedAt: new Date() }
            : {}),
          ...(nextStatus === "APPROVED_PAYMENT_PENDING"
            ? { rejectionReason: null }
            : {}),
          ...(nextStatus === "REJECTED"
            ? { rejectionReason: data.note || "Rejected by administrator." }
            : {}),
        },
      });

      const statusLabel = BOOKING_STATUS_META[nextStatus]?.label ?? nextStatus;

      await tx.bookingStatusHistory.create({
        data: {
          bookingRequestId: booking.id,
          fromStatus: prevStatus,
          toStatus: nextStatus,
          changedById: adminUserId,
          note: data.note || `Status updated inline to ${statusLabel}`,
        },
      });

      const decisionCopy =
        nextStatus === "APPROVED_PAYMENT_PENDING"
          ? buildApprovalNotificationCopy({
              requestCode: booking.requestCode,
              bookingType: booking.bookingType,
              totalPayable: resolvedTotalPayable,
              note: data.note,
            })
          : nextStatus === "REJECTED"
          ? buildRejectionNotificationCopy({
              requestCode: booking.requestCode,
              bookingType: booking.bookingType,
              reason: data.note,
            })
          : {
              title: `Admin Response: ${statusLabel}`,
              message: `Your request ${booking.requestCode} status has been updated to "${statusLabel}"${
                data.note ? `. Note: ${data.note}` : "."
              }`,
            };

      await createNotification(
        {
          userId: booking.userId,
          bookingRequestId: booking.id,
          audience: "CUSTOMER",
          type:
            nextStatus === "APPROVED_PAYMENT_PENDING"
              ? "BOOKING_APPROVED"
              : nextStatus === "REJECTED"
              ? "BOOKING_REJECTED"
              : nextStatus === "CONFIRMED"
              ? "BOOKING_CONFIRMED"
              : nextStatus === "SHIPPED"
              ? "PRODUCT_DISPATCHED"
              : nextStatus === "DELIVERED"
              ? "PRODUCT_DELIVERED"
              : "BOOKING_STATUS_UPDATED",
          title: decisionCopy.title,
          message: decisionCopy.message,
        },
        tx
      );

      await writeAuditLog(
        {
          actorId: adminUserId,
          action: "BOOKING_STATUS_ASSIGNED_INLINE",
          entityType: "BOOKING_REQUEST",
          entityId: booking.id,
          metadata: { fromStatus: prevStatus, toStatus: nextStatus, note: data.note },
        },
        tx
      );

      return saved;
    });

  return updated;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireApprover();
    const { id } = await context.params;
    const body = await request.json();
    const data = statusUpdateSchema.parse(body);

    const updated = await applyBookingStatusChange(admin.userId, id, data);

    return NextResponse.json({
      booking: updated,
      statusLabel: BOOKING_STATUS_META[updated.status]?.label ?? updated.status,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let returnTo = "/admin/bookings";
  let isForm = false;
  try {
    const admin = await requireApprover();
    const { id } = await context.params;
    const parsed = await parseFlexibleBody(request);
    isForm = parsed.isForm;
    returnTo = safeInternalRedirect(parsed.data.returnTo, "/admin/bookings");

    const data = statusUpdateSchema.parse({
      status: parsed.data.status,
      note: parsed.data.note || undefined,
    });

    const updated = await applyBookingStatusChange(admin.userId, id, data);

    if (isForm) {
      return new NextResponse(null, {
        status: 303,
        headers: { Location: returnTo },
      });
    }

    return NextResponse.json({
      booking: updated,
      statusLabel: BOOKING_STATUS_META[updated.status]?.label ?? updated.status,
    });
  } catch (error) {
    if (isForm) {
      const msg = error instanceof Error ? error.message : "Failed to update status.";
      const sep = returnTo.includes("?") ? "&" : "?";
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${returnTo}${sep}statusError=${encodeURIComponent(msg)}` },
      });
    }
    return handleApiError(error);
  }
}
