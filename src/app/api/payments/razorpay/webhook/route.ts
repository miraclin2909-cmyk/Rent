import { NextResponse } from "next/server";
import {
  finalizeVerifiedRazorpayPayment,
  getRazorpayConfig,
  verifyRazorpayWebhookSignature,
} from "@/lib/razorpay";
import { handleApiError } from "@/lib/api-utils";

export async function POST(request: Request) {
  try {
    const config = getRazorpayConfig();
    if (!config.webhookSecret) {
      return NextResponse.json(
        { error: "RAZORPAY_WEBHOOK_SECRET is not configured." },
        { status: 503 }
      );
    }

    const signature = request.headers.get("x-razorpay-signature") || "";
    const rawBody = await request.text();

    if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
      return NextResponse.json({ error: "Invalid webhook signature." }, { status: 400 });
    }

    const payload = JSON.parse(rawBody);
    const event = payload?.event;

    if (event === "payment.captured") {
      const entity = payload?.payload?.payment?.entity;
      const bookingId = entity?.notes?.bookingId;
      const userId = entity?.notes?.userId;
      const planRaw = entity?.notes?.paymentPlan;
      const paymentPlan: "FULL" | "ADVANCE" | "BALANCE" =
        planRaw === "ADVANCE" || planRaw === "BALANCE" ? planRaw : "FULL";

      if (entity?.id && entity?.order_id && bookingId && userId) {
        await finalizeVerifiedRazorpayPayment({
          bookingId,
          actorUserId: userId,
          razorpayOrderId: entity.order_id,
          razorpayPaymentId: entity.id,
          razorpayMethod: entity.method,
          amountPaise: Number(entity.amount) || 0,
          paymentPlan,
          isTestMode: config.isTestMode,
          source: "WEBHOOK",
        });
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
