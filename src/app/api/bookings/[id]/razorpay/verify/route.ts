import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  fetchRazorpayPayment,
  finalizeVerifiedRazorpayPayment,
  getRazorpayConfig,
  verifyRazorpayPaymentSignature,
} from "@/lib/razorpay";
import { handleApiError } from "@/lib/api-utils";

const verifySchema = z.object({
  razorpay_order_id: z.string().min(5),
  razorpay_payment_id: z.string().min(5),
  razorpay_signature: z.string().min(10),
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
        { error: "Razorpay API keys are not configured on the server." },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const rawBody = await request.json().catch(() => ({}));
    const data = verifySchema.parse(rawBody);

    const booking = await prisma.bookingRequest.findFirst({
      where: { OR: [{ id }, { requestCode: id }] },
      select: { id: true, userId: true, requestCode: true },
    });

    if (!booking) {
      return NextResponse.json({ error: "Booking not found." }, { status: 404 });
    }
    if (booking.userId !== session.userId) {
      return NextResponse.json(
        { error: "You are not authorized to verify payment for this booking." },
        { status: 403 }
      );
    }

    // 1. Cryptographically verify Razorpay Checkout HMAC-SHA256 signature
    const sigValid = verifyRazorpayPaymentSignature({
      orderId: data.razorpay_order_id,
      paymentId: data.razorpay_payment_id,
      signature: data.razorpay_signature,
    });
    if (!sigValid) {
      return NextResponse.json(
        { error: "Invalid Razorpay payment signature. Payment was not confirmed." },
        { status: 400 }
      );
    }

    // 2. Fetch authoritative payment record directly from Razorpay API
    const rzpPayment = await fetchRazorpayPayment(data.razorpay_payment_id);
    if (rzpPayment.order_id !== data.razorpay_order_id) {
      return NextResponse.json(
        { error: "Razorpay order ID mismatch. Payment rejected." },
        { status: 400 }
      );
    }
    if (rzpPayment.notes?.bookingId && rzpPayment.notes.bookingId !== booking.id) {
      return NextResponse.json(
        { error: "Razorpay payment does not belong to this booking." },
        { status: 400 }
      );
    }
    if (!["captured", "authorized"].includes((rzpPayment.status || "").toLowerCase())) {
      return NextResponse.json(
        {
          error:
            rzpPayment.error_description ||
            `Payment is not completed (status: ${rzpPayment.status}).`,
        },
        { status: 400 }
      );
    }

    const planFromNotes = rzpPayment.notes?.paymentPlan;
    const resolvedPlan: "FULL" | "ADVANCE" | "BALANCE" =
      planFromNotes === "ADVANCE" || planFromNotes === "BALANCE" || planFromNotes === "FULL"
        ? planFromNotes
        : data.paymentPlan;

    // 3. Finalize atomically with inventory locking & idempotency protection
    const result = await finalizeVerifiedRazorpayPayment({
      bookingId: booking.id,
      actorUserId: session.userId,
      razorpayOrderId: data.razorpay_order_id,
      razorpayPaymentId: data.razorpay_payment_id,
      razorpayMethod: rzpPayment.method,
      amountPaise: rzpPayment.amount,
      paymentPlan: resolvedPlan,
      isTestMode: config.isTestMode,
      source: "CHECKOUT",
    });

    return NextResponse.json({
      ok: true,
      ...result,
      message: result.alreadyProcessed
        ? "Payment was already verified."
        : result.remainingBalance > 0
        ? `Advance payment verified via ${config.isTestMode ? "Razorpay Test Mode" : "Razorpay"}! Booking confirmed.`
        : `Payment verified via ${config.isTestMode ? "Razorpay Test Mode" : "Razorpay"}! Booking is paid in full.`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
