import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  RAZORPAY_BALANCE_ALLOWED_STATUSES,
  createRazorpayOrder,
  getRazorpayConfig,
} from "@/lib/razorpay";
import { calculatePaymentSummary } from "@/lib/payment-options";
import { handleApiError } from "@/lib/api-utils";

const createOrderSchema = z.object({
  paymentPlan: z.enum(["FULL", "ADVANCE", "BALANCE"]).optional().default("FULL"),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth();
    const config = getRazorpayConfig();

    if (!config.configured) {
      return NextResponse.json(
        {
          error:
            "Razorpay Test Mode keys are not configured yet. Please configure RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.",
        },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const rawBody = await request.json().catch(() => ({}));
    const { paymentPlan } = createOrderSchema.parse(rawBody);

    const booking = await prisma.bookingRequest.findFirst({
      where: { OR: [{ id }, { requestCode: id }] },
      include: {
        quotation: true,
        payments: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!booking) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }
    if (booking.userId !== session.userId) {
      return NextResponse.json(
        { error: "You are not authorized to pay for this booking." },
        { status: 403 }
      );
    }
    if (!booking.quotation) {
      return NextResponse.json(
        { error: "Quotation has not been issued yet. Wait for admin approval." },
        { status: 400 }
      );
    }

    const fullTotal = Number(booking.quotation.totalPayable);
    const summary = calculatePaymentSummary(
      fullTotal,
      booking.payments.map((p) => ({ amount: Number(p.amount), status: p.status }))
    );

    if (summary.hasPendingSubmission) {
      return NextResponse.json(
        { error: "A payment is already submitted and awaiting administrator verification." },
        { status: 409 }
      );
    }

    const isBalance =
      paymentPlan === "BALANCE" ||
      (summary.hasBalanceDue && booking.status !== "APPROVED_PAYMENT_PENDING");

    if (isBalance) {
      if (!RAZORPAY_BALANCE_ALLOWED_STATUSES.has(booking.status)) {
        return NextResponse.json(
          { error: "Remaining balance cannot be paid in the current booking status." },
          { status: 400 }
        );
      }
      if (summary.remainingBalance <= 0) {
        return NextResponse.json(
          { error: "This booking has already been paid in full." },
          { status: 400 }
        );
      }
    } else if (booking.status !== "APPROVED_PAYMENT_PENDING") {
      return NextResponse.json(
        { error: "Payment can only be initiated after admin approval." },
        { status: 400 }
      );
    }

    const resolvedPlan: "FULL" | "BALANCE" = isBalance ? "BALANCE" : "FULL";

    // Authoritative server-side amount: always 100% full payment (no part-payment splits)
    const amountInr = isBalance ? summary.remainingBalance : fullTotal;

    const order = await createRazorpayOrder({
      amountInr,
      receipt: `${booking.requestCode}-${resolvedPlan}`.slice(0, 40),
      notes: {
        bookingId: booking.id,
        requestCode: booking.requestCode,
        paymentPlan: resolvedPlan,
        userId: session.userId,
      },
    });

    return NextResponse.json({
      orderId: order.id,
      amountPaise: order.amount,
      amountInr,
      currency: order.currency,
      keyId: config.keyId,
      isTestMode: config.isTestMode,
      paymentPlan: resolvedPlan,
      requestCode: booking.requestCode,
      prefill: {
        name: booking.customerName,
        email: booking.customerEmail,
        contact: booking.customerPhone,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
