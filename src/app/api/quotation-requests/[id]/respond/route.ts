import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { generateRequestCode } from "@/lib/format";
import { calculateRentalAvailability, lockInventoryRow } from "@/lib/inventory";
import { createNotification, notifyAllAdmins } from "@/lib/notifications";
import { calculateInclusiveRentalDays } from "@/lib/rental-dates";
import { writeAuditLog } from "@/lib/audit";
import {
  DEFAULT_PAYMENT_SETTINGS,
  DEFAULT_RENTAL_SETTINGS,
  getSetting,
  type PaymentSettings,
  type RentalSettings,
} from "@/lib/settings";
import {
  getQuotationRequestById,
  round2,
  updateQuotationRequest,
} from "@/lib/quotation-requests-store";

const respondSchema = z.object({
  decision: z.enum(["ACCEPT", "DECLINE"]),
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

// Prevent concurrent duplicate booking creation for the same quotation
const g = globalThis as unknown as {
  __qrAcceptLocks?: Map<string, Promise<NextResponse>>;
};
if (!g.__qrAcceptLocks) g.__qrAcceptLocks = new Map();

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let session;
  try {
    session = await getSession().catch(() => null);
  } catch {
    session = null;
  }

  if (!session) {
    return NextResponse.json(
      { error: "Please sign in to respond to this quotation." },
      { status: 401 }
    );
  }

  let parsed;
  try {
    const body = await request.json();
    parsed = respondSchema.parse(body);
  } catch (error) {
    return handleApiError(error);
  }

  const quotation = await getQuotationRequestById(id);
  if (!quotation || quotation.userId !== session.userId) {
    return NextResponse.json({ error: "Quotation request not found." }, { status: 404 });
  }

  if (quotation.status !== "APPROVED_QUOTED") {
    return NextResponse.json(
      {
        error:
          quotation.status === "REJECTED"
            ? "This quotation request was rejected by the administrator and cannot be accepted."
            : "This quotation is still pending administrator review.",
      },
      { status: 400 }
    );
  }

  if (parsed.decision === "DECLINE") {
    if (quotation.bookingRequestId) {
      return NextResponse.json(
        {
          error: `This quotation has already been accepted and converted to booking ${quotation.bookingRequestCode || quotation.bookingRequestId}.`,
        },
        { status: 409 }
      );
    }

    if (quotation.customerDecision === "DECLINED") {
      return NextResponse.json({ quotation, deduplicated: true });
    }

    const updated = await updateQuotationRequest(id, {
      customerDecision: "DECLINED",
      customerDecisionAt: new Date().toISOString(),
      customerDeclineReason: parsed.reason?.trim() || null,
    });

    await Promise.allSettled([
      notifyAllAdmins({
        quotationRequestId: quotation.id,
        quotationRequestCode: quotation.requestCode,
        type: "QUOTATION_DECLINED",
        title: `Quotation Declined by Customer (${quotation.requestCode})`,
        message: `${quotation.customerName} declined the approved ${quotation.requestType.toLowerCase()} quotation ${quotation.requestCode}.${parsed.reason?.trim() ? ` Reason: ${parsed.reason.trim()}` : ""}`,
      }),
    ]);

    return NextResponse.json({
      quotation: updated,
      message: "Quotation declined. The administrator has been notified.",
    });
  }

  // ACCEPT & PROCEED TO BOOKING — serialize concurrent requests for the same quotation ID
  const lockKey = quotation.id;
  const existingLock = g.__qrAcceptLocks!.get(lockKey);
  if (existingLock) {
    return existingLock;
  }

  const work = (async (): Promise<NextResponse> => {
    try {
      const idempotencyKey = `quotation:${quotation.id}`;

      // Fast path: already converted to a booking request
      if (quotation.bookingRequestId) {
        const existingBooking = await prisma.bookingRequest.findUnique({
          where: { id: quotation.bookingRequestId },
          include: { items: true, rentalDetail: true, quotation: true },
        });
        if (existingBooking) {
          return NextResponse.json(
            {
              booking: existingBooking,
              quotation,
              deduplicated: true,
              message: `Booking ${existingBooking.requestCode} was already created from this quotation.`,
            },
            { status: 200 }
          );
        }
      }

      const [existingByKey, userRecord, defaultAddress, paymentSettings, rentalSettings] =
        await Promise.all([
          prisma.bookingRequest.findUnique({
            where: { idempotencyKey },
            include: { items: true, rentalDetail: true, quotation: true },
          }),
          prisma.user.findUnique({
            where: { id: session.userId },
            select: { fullName: true, email: true, phone: true },
          }),
          prisma.address.findFirst({
            where: { userId: session.userId },
            orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
          }),
          getSetting<PaymentSettings>("payment", DEFAULT_PAYMENT_SETTINGS),
          getSetting<RentalSettings>("rental", DEFAULT_RENTAL_SETTINGS),
        ]);

      if (existingByKey) {
        const updatedQuotation = await updateQuotationRequest(quotation.id, {
          customerDecision: "ACCEPTED",
          customerDecisionAt: quotation.customerDecisionAt || new Date().toISOString(),
          bookingRequestId: existingByKey.id,
          bookingRequestCode: existingByKey.requestCode,
        });
        return NextResponse.json(
          {
            booking: existingByKey,
            quotation: updatedQuotation ?? quotation,
            deduplicated: true,
            message: `Booking ${existingByKey.requestCode} was already created from this quotation.`,
          },
          { status: 200 }
        );
      }

      const isRental = quotation.requestType === "RENTAL";
      const bookingType: "BUY" | "RENT" = isRental ? "RENT" : "BUY";

      const subtotal = round2(quotation.confirmedSubtotal ?? quotation.estimatedSubtotal);
      const discountAmount = round2(
        Math.min(subtotal, Math.max(0, quotation.confirmedDiscountAmount ?? 0))
      );
      const taxAmount = round2(quotation.confirmedTaxAmount ?? quotation.estimatedTaxAmount);
      const securityDeposit = isRental ? round2(quotation.confirmedSecurityDeposit ?? 0) : 0;
      const totalPayable = round2(Math.max(0, subtotal - discountAmount) + taxAmount + securityDeposit);

      const unitPrice = isRental
        ? round2(quotation.confirmedDailyRate ?? quotation.dailyRatePerStandardUnit ?? 0)
        : round2(quotation.confirmedUnitPrice ?? quotation.requestedUnitPrice);

      const startDate =
        isRental && quotation.startDate ? new Date(quotation.startDate) : null;
      const endDate =
        isRental && quotation.endDate ? new Date(quotation.endDate) : null;
      const durationDays =
        isRental && startDate && endDate
          ? Math.max(1, quotation.rentalDays ?? calculateInclusiveRentalDays(startDate, endDate))
          : 0;

      const deadlineHours = Math.max(1, Number(paymentSettings.defaultDeadlineHours) || 48);
      const paymentDeadline = new Date(Date.now() + deadlineHours * 60 * 60 * 1000);

      const deliveryAddress =
        quotation.deliveryAddress ||
        quotation.eventLocation ||
        defaultAddress?.line1 ||
        "Delivery address to be confirmed";
      const city = defaultAddress?.city || "To be confirmed";
      const state = defaultAddress?.state || "To be confirmed";
      const postalCode = quotation.pincode || defaultAddress?.postalCode || "—";
      const customerPhone =
        quotation.customerPhone || userRecord?.phone || "To be confirmed";

      const noteParts: string[] = [`Created from approved quotation ${quotation.requestCode}.`];
      if (discountAmount > 0) {
        const discountLabel =
          quotation.confirmedDiscountType === "PERCENT" && quotation.confirmedDiscountValue
            ? `${quotation.confirmedDiscountValue}% (INR ${discountAmount.toFixed(2)})`
            : `INR ${discountAmount.toFixed(2)}`;
        noteParts.push(`Discount applied: ${discountLabel}.`);
      }
      if (isRental && quotation.requestedWidth && quotation.requestedHeight) {
        noteParts.push(
          `Dimensions: ${quotation.requestedWidth} × ${quotation.requestedHeight} ${quotation.measurementUnit || "ft"} (${quotation.standardUnitsCount ?? 1} std unit(s)).`
        );
      }
      if (quotation.customerNotes) {
        noteParts.push(`Customer notes: ${quotation.customerNotes}`);
      }
      if (quotation.adminRemarks) {
        noteParts.push(`Admin terms/remarks: ${quotation.adminRemarks}`);
      }
      if (isRental && rentalSettings.defaultRentalTerms) {
        noteParts.push(`Rental terms: ${rentalSettings.defaultRentalTerms}`);
      }
      const combinedNotes = noteParts.join(" ");

      const createdBooking = await prisma.$transaction(async (tx) => {
        const product = await tx.product.findUnique({
          where: { id: quotation.productId },
          include: { inventory: true },
        });
        if (!product || !product.isActive) {
          throw new Error("The quoted product is no longer active.");
        }

        const inv = await lockInventoryRow(tx, product.id);

        if (bookingType === "BUY") {
          if (inv.availableQuantity < quotation.quantity) {
            throw new Error(
              `Insufficient available stock to convert this purchase quotation. Available: ${inv.availableQuantity}, requested: ${quotation.quantity}.`
            );
          }
          await tx.inventory.update({
            where: { id: inv.id },
            data: {
              availableQuantity: { decrement: quotation.quantity },
              reservedQuantity: { increment: quotation.quantity },
            },
          });
        } else if (startDate && endDate) {
          const avail = await calculateRentalAvailability(tx, product.id, startDate, endDate);
          if (avail.availableForWindow < quotation.quantity) {
            throw new Error(
              `Insufficient availability for the quoted rental dates (${avail.availableForWindow} available, incl. ${avail.bufferDays}-day buffer).`
            );
          }
        }

        const requestCode = generateRequestCode(bookingType);

        const booking = await tx.bookingRequest.create({
          data: {
            requestCode,
            userId: session.userId,
            bookingType,
            status: "APPROVED_PAYMENT_PENDING",
            paymentStatus: "AWAITING_PAYMENT",
            customerName: quotation.customerName,
            customerEmail: quotation.customerEmail,
            customerPhone,
            deliveryAddress,
            city,
            state,
            postalCode,
            eventLocation: isRental ? quotation.eventLocation : null,
            notes: combinedNotes,
            idempotencyKey,
            approvedAt: quotation.reviewedAt ? new Date(quotation.reviewedAt) : new Date(),
            approvedById: quotation.reviewedById || null,
            sourceQuotationId: quotation.id,
            sourceQuotationCode: quotation.requestCode,
            items: {
              create: {
                productId: product.id,
                quantity: quotation.quantity,
                unitPrice,
                securityDeposit: isRental ? securityDeposit : null,
                lineTotal: subtotal,
              },
            },
            rentalDetail:
              isRental && startDate && endDate
                ? {
                    create: {
                      startDate,
                      endDate,
                      durationDays,
                      bufferDays: product.prepBufferDays,
                      eventLocation: quotation.eventLocation,
                      rentalStatus: "PENDING",
                    },
                  }
                : undefined,
            statusHistory: {
              create: {
                toStatus: "APPROVED_PAYMENT_PENDING",
                changedById: session.userId,
                note: `Booking created directly from admin-approved quotation ${quotation.requestCode} (Total: INR ${totalPayable.toFixed(2)}). Awaiting payment.`,
              },
            },
          } as Parameters<typeof tx.bookingRequest.create>[0]["data"],
          include: { items: true, rentalDetail: true },
        });

        if (bookingType === "BUY") {
          await tx.inventoryTransaction.create({
            data: {
              inventoryId: inv.id,
              bookingRequestId: booking.id,
              type: "RESERVE",
              quantityDelta: -quotation.quantity,
              previousAvailable: inv.availableQuantity,
              newAvailable: inv.availableQuantity - quotation.quantity,
              notes: `Reserved pending payment for booking ${booking.requestCode} (from quotation ${quotation.requestCode})`,
              performedById: session.userId,
            },
          });
        }

        await tx.quotation.create({
          data: {
            bookingRequestId: booking.id,
            subtotal,
            taxAmount,
            deliveryCharge: 0,
            securityDeposit,
            discountAmount,
            totalPayable,
            paymentInstructions: paymentSettings.defaultInstructions,
            paymentDeadline,
            notes: combinedNotes,
            issuedById: quotation.reviewedById || session.userId,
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

        await createNotification(
          {
            userId: session.userId,
            bookingRequestId: booking.id,
            quotationRequestId: quotation.id,
            quotationRequestCode: quotation.requestCode,
            audience: "CUSTOMER",
            type: "BOOKING_APPROVED",
            title: `Booking Created (${booking.requestCode})`,
            message: `You accepted quotation ${quotation.requestCode}. Booking ${booking.requestCode} has been created with the admin-approved total of INR ${totalPayable.toFixed(2)} and is ready for payment.`,
          },
          tx
        );

        await notifyAllAdmins(
          {
            bookingRequestId: booking.id,
            quotationRequestId: quotation.id,
            quotationRequestCode: quotation.requestCode,
            type: "QUOTATION_ACCEPTED",
            title: `Quotation Accepted — Booking Created (${booking.requestCode})`,
            message: `${quotation.customerName} accepted ${quotation.requestType.toLowerCase()} quotation ${quotation.requestCode}. Linked booking ${booking.requestCode} is awaiting payment.`,
          },
          tx
        );

        await writeAuditLog(
          {
            actorId: session.userId,
            action: "QUOTATION_ACCEPTED_BOOKING_CREATED",
            entityType: "BOOKING_REQUEST",
            entityId: booking.id,
            metadata: {
              requestCode: booking.requestCode,
              sourceQuotationId: quotation.id,
              sourceQuotationCode: quotation.requestCode,
              totalPayable,
            },
          },
          tx
        );

        return booking;
      });

      const updatedQuotation = await updateQuotationRequest(quotation.id, {
        customerDecision: "ACCEPTED",
        customerDecisionAt: new Date().toISOString(),
        bookingRequestId: createdBooking.id,
        bookingRequestCode: createdBooking.requestCode,
      });

      return NextResponse.json(
        {
          booking: createdBooking,
          quotation: updatedQuotation ?? quotation,
          message: `Booking ${createdBooking.requestCode} created from approved quotation ${quotation.requestCode}.`,
        },
        { status: 201 }
      );
    } catch (error) {
      return handleApiError(error);
    }
  })().finally(() => {
    g.__qrAcceptLocks?.delete(lockKey);
  });

  g.__qrAcceptLocks!.set(lockKey, work);
  return work;
}
