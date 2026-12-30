import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireApprover } from "@/lib/auth";
import { verifyPaymentSchema } from "@/lib/validation";
import { calculateRentalAvailability, lockInventoryRow } from "@/lib/inventory";
import { calculatePaymentSummary } from "@/lib/payment-options";
import { createNotification } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { parseFlexibleBody, safeInternalRedirect } from "@/lib/cart-server";
import { formatCurrency } from "@/lib/format";
import { handleApiError } from "@/lib/api-utils";

const POST_CONFIRM_STATUSES = new Set([
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "RENTAL_ACTIVE",
  "RETURNED",
  "COMPLETED",
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let isForm = false;
  let returnTo = "/admin/payments";
  try {
    const admin = await requireApprover();
    const { id } = await context.params;
    const parsed = await parseFlexibleBody(request);
    isForm = parsed.isForm;
    returnTo = safeInternalRedirect(parsed.data.returnTo, "/admin/payments");

    const data = verifyPaymentSchema.parse({
      action: parsed.data.action,
      remarks: parsed.data.remarks || "",
    });

    const result = await prisma.$transaction(
      async (tx) => {
        // Lock payment row first so simultaneous verifications serialize strictly
        await tx.$queryRaw`
          SELECT id FROM payments WHERE id = ${id} FOR UPDATE
        `;

        const payment = await tx.payment.findUnique({
          where: { id },
          include: {
            bookingRequest: {
              include: {
                items: true,
                rentalDetail: true,
                quotation: { select: { totalPayable: true } },
                payments: { select: { id: true, amount: true, status: true } },
              },
            },
          },
        });

        if (!payment) throw new Error("Payment record not found.");
        if (payment.status === "PAYMENT_VERIFIED") {
          throw new Error("This payment has already been verified.");
        }

        const booking = payment.bookingRequest;
        const alreadyConfirmed =
          Boolean(booking.confirmedAt) ||
          POST_CONFIRM_STATUSES.has(booking.status) ||
          booking.payments.some(
            (p) => p.id !== payment.id && p.status === "PAYMENT_VERIFIED"
          );

        if (data.action === "REJECT") {
          const rejectedPayment = await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: "PAYMENT_REJECTED",
              remarks:
                data.remarks || "Payment verification rejected by administrator.",
              verifiedById: admin.userId,
              verifiedAt: new Date(),
            },
          });

          // If booking was already confirmed (e.g. advance already verified), preserve active status!
          const nextStatus = alreadyConfirmed
            ? booking.status
            : "APPROVED_PAYMENT_PENDING";
          const nextPaymentStatus = alreadyConfirmed
            ? "PAYMENT_VERIFIED"
            : "PAYMENT_REJECTED";

          await tx.bookingRequest.update({
            where: { id: booking.id },
            data: {
              status: nextStatus,
              paymentStatus: nextPaymentStatus,
            },
          });

          const reasonClean = (data.remarks || "Verification failed").replace(/\.+$/, "");
          await tx.bookingStatusHistory.create({
            data: {
              bookingRequestId: booking.id,
              fromStatus: booking.status,
              toStatus: nextStatus,
              changedById: admin.userId,
              note: `Payment rejected: ${reasonClean}. ${
                alreadyConfirmed
                  ? "Existing confirmed booking remains active; remaining balance still due."
                  : "Booking remains unconfirmed."
              }`,
            },
          });

          await createNotification(
            {
              userId: booking.userId,
              bookingRequestId: booking.id,
              audience: "CUSTOMER",
              type: "PAYMENT_REJECTED",
              title: alreadyConfirmed
                ? "Remaining Balance Payment Rejected"
                : "Payment Verification Failed",
              message: `Payment of ${formatCurrency(Number(payment.amount))} for ${
                booking.requestCode
              } could not be verified. Remarks: ${
                data.remarks || "Please resubmit valid payment details."
              }`,
            },
            tx
          );

          await writeAuditLog(
            {
              actorId: admin.userId,
              action: "PAYMENT_REJECTED",
              entityType: "PAYMENT",
              entityId: payment.id,
              metadata: { bookingId: booking.id, remarks: data.remarks },
            },
            tx
          );

          return { payment: rejectedPayment, bookingStatus: nextStatus };
        }

        // VERIFY path — commit inventory allocation ONLY on first confirmation (never double-allocate on balance payment!)
        if (!alreadyConfirmed) {
          for (const item of booking.items) {
            const inv = await lockInventoryRow(tx, item.productId);

            if (booking.bookingType === "BUY") {
              const alreadyReserved = inv.reservedQuantity >= item.quantity;
              let nextAvailable = inv.availableQuantity;
              let availableDelta = 0;

              if (alreadyReserved) {
                await tx.inventory.update({
                  where: { id: inv.id },
                  data: {
                    reservedQuantity: { decrement: item.quantity },
                    soldQuantity: { increment: item.quantity },
                  },
                });
              } else {
                if (inv.availableQuantity < item.quantity) {
                  throw new Error(
                    `Insufficient stock to confirm sale for ${booking.requestCode}.`
                  );
                }
                nextAvailable = inv.availableQuantity - item.quantity;
                availableDelta = -item.quantity;
                await tx.inventory.update({
                  where: { id: inv.id },
                  data: {
                    availableQuantity: nextAvailable,
                    soldQuantity: { increment: item.quantity },
                  },
                });
              }

              await tx.inventoryTransaction.create({
                data: {
                  inventoryId: inv.id,
                  bookingRequestId: booking.id,
                  type: "SELL",
                  quantityDelta: availableDelta,
                  previousAvailable: inv.availableQuantity,
                  newAvailable: nextAvailable,
                  notes: alreadyReserved
                    ? `Converted ${item.quantity} reserved unit(s) to sold on verified payment for ${booking.requestCode}`
                    : `Committed sale allocation on verified payment for ${booking.requestCode}`,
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
                  `Conflicting rental allocation detected while confirming ${booking.requestCode}. Available: ${avail.availableForWindow}.`
                );
              }
              const nextAvailable = Math.max(0, inv.availableQuantity - item.quantity);
              await tx.inventory.update({
                where: { id: inv.id },
                data: {
                  availableQuantity: nextAvailable,
                  rentedQuantity: { increment: item.quantity },
                },
              });
              await tx.inventoryTransaction.create({
                data: {
                  inventoryId: inv.id,
                  bookingRequestId: booking.id,
                  type: "RENT_OUT",
                  quantityDelta: -item.quantity,
                  previousAvailable: inv.availableQuantity,
                  newAvailable: nextAvailable,
                  notes: `Committed rental allocation on verified payment for ${booking.requestCode}`,
                  performedById: admin.userId,
                },
              });
            }
          }
        }

        const verifiedPayment = await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: "PAYMENT_VERIFIED",
            remarks: data.remarks || payment.remarks || "Payment verified by administrator.",
            verifiedById: admin.userId,
            verifiedAt: new Date(),
          },
        });

        await tx.payment.deleteMany({
          where: {
            bookingRequestId: booking.id,
            status: "AWAITING_PAYMENT",
            transactionReference: null,
          },
        });

        // Compute remaining balance AFTER this verification
        const updatedPayments = booking.payments.map((p) =>
          p.id === payment.id
            ? { amount: Number(p.amount), status: "PAYMENT_VERIFIED" }
            : { amount: Number(p.amount), status: p.status }
        );
        const totalPayable = booking.quotation
          ? Number(booking.quotation.totalPayable)
          : Number(payment.amount);
        const summary = calculatePaymentSummary(totalPayable, updatedPayments);

        const nextBookingStatus = alreadyConfirmed ? booking.status : "CONFIRMED";

        await tx.bookingRequest.update({
          where: { id: booking.id },
          data: {
            status: nextBookingStatus,
            paymentStatus: "PAYMENT_VERIFIED",
            confirmedAt: booking.confirmedAt ?? new Date(),
          },
        });

        await tx.shipment.upsert({
          where: { bookingRequestId: booking.id },
          update: {},
          create: {
            bookingRequestId: booking.id,
            status: "ORDER_PROCESSING",
            remarks: "Booking confirmed; queued for fulfilment.",
            updatedById: admin.userId,
          },
        });

        await tx.bookingStatusHistory.create({
          data: {
            bookingRequestId: booking.id,
            fromStatus: booking.status,
            toStatus: nextBookingStatus,
            changedById: admin.userId,
            note: alreadyConfirmed
              ? `Remaining balance verified (${formatCurrency(Number(payment.amount))}, Ref: ${
                  payment.transactionReference ?? payment.id
                }). Paid in full: ${summary.isFullyPaid ? "Yes" : "Partial"}.`
              : `Payment verified (${formatCurrency(Number(payment.amount))}, Ref: ${
                  payment.transactionReference ?? payment.id
                }). Inventory committed and booking confirmed.${
                  summary.remainingBalance > 0
                    ? ` Remaining balance due: ${formatCurrency(summary.remainingBalance)}.`
                    : ""
                }`,
          },
        });

        await createNotification(
          {
            userId: booking.userId,
            bookingRequestId: booking.id,
            audience: "CUSTOMER",
            type: alreadyConfirmed ? "PAYMENT_VERIFIED" : "BOOKING_CONFIRMED",
            title: alreadyConfirmed
              ? summary.isFullyPaid
                ? "Remaining Balance Verified — Paid in Full"
                : "Additional Payment Verified"
              : summary.remainingBalance > 0
              ? "Advance Verified — Remaining Balance Option Available"
              : "Payment Verified & Booking Confirmed",
            message: alreadyConfirmed
              ? `Your remaining balance payment of ${formatCurrency(
                  Number(payment.amount)
                )} for ${booking.requestCode} has been verified.${
                  summary.isFullyPaid
                    ? " Your booking is now paid in full."
                    : ` Remaining balance: ${formatCurrency(summary.remainingBalance)}.`
                }`
              : summary.remainingBalance > 0
              ? `Your advance payment of ${formatCurrency(
                  Number(payment.amount)
                )} for ${
                  booking.requestCode
                } is verified and your booking is confirmed! Remaining balance due: ${formatCurrency(
                  summary.remainingBalance
                )}. Open your booking to pay the remaining balance via UPI, Net Banking, or Card.`
              : `Your payment for ${booking.requestCode} has been verified. Your booking is now confirmed and queued for fulfilment.`,
          },
          tx
        );

        await writeAuditLog(
          {
            actorId: admin.userId,
            action: alreadyConfirmed
              ? "BALANCE_PAYMENT_VERIFIED"
              : "PAYMENT_VERIFIED_BOOKING_CONFIRMED",
            entityType: "PAYMENT",
            entityId: payment.id,
            metadata: {
              bookingId: booking.id,
              requestCode: booking.requestCode,
              amount: Number(payment.amount),
              remainingBalance: summary.remainingBalance,
            },
          },
          tx
        );

        return { payment: verifiedPayment, bookingStatus: nextBookingStatus };
      },
      { isolationLevel: "ReadCommitted" }
    );

    if (isForm) {
      const target = new URL(returnTo, "http://internal.local");
      target.searchParams.set(data.action === "VERIFY" ? "verified" : "rejected", "1");
      target.searchParams.delete("payError");
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${target.pathname}${target.search}` },
      });
    }

    return NextResponse.json({
      payment: { ...result.payment, amount: Number(result.payment.amount) },
      bookingStatus: result.bookingStatus,
    });
  } catch (error) {
    if (isForm) {
      const msg =
        error instanceof Error ? error.message : "Payment verification action failed.";
      const target = new URL(returnTo, "http://internal.local");
      target.searchParams.set("payError", msg);
      target.searchParams.delete("verified");
      target.searchParams.delete("rejected");
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${target.pathname}${target.search}` },
      });
    }
    return handleApiError(error);
  }
}
