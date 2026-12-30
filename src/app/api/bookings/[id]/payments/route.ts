import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { submitPaymentSchema } from "@/lib/validation";
import { calculatePaymentSummary } from "@/lib/payment-options";
import { createNotification, notifyAllAdmins } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { parseFlexibleBody, safeInternalRedirect } from "@/lib/cart-server";
import { formatCurrency } from "@/lib/format";
import { handleApiError } from "@/lib/api-utils";

const BALANCE_ALLOWED_STATUSES = new Set([
  "APPROVED_PAYMENT_PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "RENTAL_ACTIVE",
  "RETURNED",
]);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let isForm = false;
  let returnTo = "/my-bookings";
  let submittedPlan: "FULL" | "ADVANCE" | "BALANCE" = "FULL";

  try {
    const session = await requireAuth();
    const { id } = await context.params;
    returnTo = `/my-bookings/${id}`;

    const parsed = await parseFlexibleBody(request);
    isForm = parsed.isForm;
    if (parsed.data.returnTo) {
      returnTo = safeInternalRedirect(parsed.data.returnTo, `/my-bookings/${id}`);
    }

    const rawPlan = (parsed.data.paymentPlan || "FULL").toUpperCase();
    submittedPlan = rawPlan === "BALANCE" ? "BALANCE" : "FULL";

    const data = submitPaymentSchema.parse({
      method: parsed.data.method,
      paymentPlan: submittedPlan,
      transactionReference: parsed.data.transactionReference,
      remarks: parsed.data.remarks || "",
      proofUrl: parsed.data.proofUrl || "",
      proofName: parsed.data.proofName || "",
      proofMime: parsed.data.proofMime || "",
    });

    const payment = await prisma.$transaction(async (tx) => {
      const booking = await tx.bookingRequest.findUnique({
        where: { id },
        include: { quotation: true, payments: { orderBy: { createdAt: "desc" } } },
      });

      if (!booking) throw new Error("Booking not found.");
      if (booking.userId !== session.userId) {
        throw new Error("You are not authorized to submit payment for this booking.");
      }
      if (!booking.quotation) {
        throw new Error(
          "Payment can only be submitted after the administrator approves the booking and issues a quotation."
        );
      }

      const fullTotal = Number(booking.quotation.totalPayable);
      const summary = calculatePaymentSummary(
        fullTotal,
        booking.payments.map((p) => ({ amount: Number(p.amount), status: p.status }))
      );

      if (summary.hasPendingSubmission) {
        throw new Error(
          "A payment is already submitted and awaiting administrator verification."
        );
      }

      const isBalance =
        data.paymentPlan === "BALANCE" ||
        (summary.hasBalanceDue && booking.status !== "APPROVED_PAYMENT_PENDING");

      if (isBalance) {
        if (!BALANCE_ALLOWED_STATUSES.has(booking.status)) {
          throw new Error("Remaining balance cannot be submitted in the current booking status.");
        }
        if (summary.remainingBalance <= 0) {
          throw new Error("This booking has already been paid in full.");
        }
      } else if (booking.status !== "APPROVED_PAYMENT_PENDING") {
        throw new Error(
          "Payment can only be submitted after the administrator approves the booking and issues a quotation."
        );
      }

      // Authoritative server-side amount calculation: always 100% full payment (no part-payment splits)
      const amount = isBalance ? summary.remainingBalance : fullTotal;

      const planLabel = isBalance
        ? `[Remaining Balance Payment — Full ${formatCurrency(
            fullTotal
          )}, Paid ${formatCurrency(summary.verifiedPaid)}]`
        : booking.bookingType === "RENT"
        ? "[Rental Full Payment 100%]"
        : "[Full Purchase Payment 100%]";

      const mergedRemarks = data.remarks?.trim()
        ? `${planLabel} ${data.remarks.trim()}`
        : planLabel;

      const created = await tx.payment.create({
        data: {
          bookingRequestId: booking.id,
          amount,
          method: data.method,
          status: "PAYMENT_SUBMITTED",
          transactionReference: data.transactionReference,
          remarks: mergedRemarks,
          proofs: data.proofUrl
            ? {
                create: {
                  fileUrl: data.proofUrl,
                  fileName: data.proofName || "payment-proof",
                  mimeType: data.proofMime || "application/octet-stream",
                },
              }
            : undefined,
        },
        include: { proofs: true },
      });

      // Remove auto-created empty AWAITING_PAYMENT placeholder rows now that a real payment was submitted
      await tx.payment.deleteMany({
        where: {
          bookingRequestId: booking.id,
          status: "AWAITING_PAYMENT",
          transactionReference: null,
        },
      });

      // Preserve active fulfilment status when paying remaining balance after booking confirmation!
      const nextBookingStatus =
        booking.status === "APPROVED_PAYMENT_PENDING"
          ? "PAYMENT_UNDER_VERIFICATION"
          : booking.status;

      await tx.bookingRequest.update({
        where: { id: booking.id },
        data: {
          status: nextBookingStatus,
          paymentStatus: "PAYMENT_SUBMITTED",
        },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingRequestId: booking.id,
          fromStatus: booking.status,
          toStatus: nextBookingStatus,
          changedById: session.userId,
          note: `${planLabel} via ${data.method.replace(/_/g, " ")} — Ref: ${
            data.transactionReference
          } submitted for admin verification`,
        },
      });

      await createNotification(
        {
          userId: session.userId,
          bookingRequestId: booking.id,
          audience: "CUSTOMER",
          type: "PAYMENT_SUBMITTED",
          title: isBalance
            ? "Remaining Balance Submitted"
            : "Payment Submitted for Verification",
          message: `Your ${isBalance ? "remaining balance " : ""}payment of ${formatCurrency(
            amount
          )} (${data.method.replace(/_/g, " ")}, Ref: ${
            data.transactionReference
          }) for ${booking.requestCode} is under administrator verification.`,
        },
        tx
      );

      await notifyAllAdmins(
        {
          bookingRequestId: booking.id,
          type: "PAYMENT_SUBMITTED",
          title: isBalance
            ? "Remaining Balance Verification Required"
            : "Payment Verification Required",
          message: `${booking.customerName} submitted ${formatCurrency(
            amount
          )} ${planLabel} via ${data.method.replace(/_/g, " ")} (Ref: ${
            data.transactionReference
          }) for ${booking.requestCode}.`,
        },
        tx
      );

      await writeAuditLog(
        {
          actorId: session.userId,
          action: isBalance ? "BALANCE_PAYMENT_SUBMITTED" : "PAYMENT_SUBMITTED",
          entityType: "PAYMENT",
          entityId: created.id,
          metadata: {
            bookingId: booking.id,
            requestCode: booking.requestCode,
            paymentPlan: isBalance ? "BALANCE" : "FULL",
            method: data.method,
            transactionReference: data.transactionReference,
            amount,
            fullTotal,
          },
        },
        tx
      );

      return created;
    });

    if (isForm) {
      const targetUrl = new URL(returnTo, "http://internal.local");
      targetUrl.searchParams.set("paymentSubmitted", "1");
      targetUrl.searchParams.delete("paymentError");
      const hash =
        targetUrl.hash || (submittedPlan === "BALANCE" ? "#balance-payment" : "#payment-options");
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${targetUrl.pathname}${targetUrl.search}${hash}` },
      });
    }

    return NextResponse.json(
      {
        payment: { ...payment, amount: Number(payment.amount) },
        message: "Payment details submitted and queued for administrator verification.",
      },
      { status: 201 }
    );
  } catch (error) {
    if (isForm) {
      const msg = error instanceof Error ? error.message : "Failed to submit payment.";
      const targetUrl = new URL(returnTo, "http://internal.local");
      targetUrl.searchParams.set("paymentError", msg);
      const hash =
        targetUrl.hash || (submittedPlan === "BALANCE" ? "#balance-payment" : "#payment-options");
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${targetUrl.pathname}${targetUrl.search}${hash}` },
      });
    }
    return handleApiError(error);
  }
}
