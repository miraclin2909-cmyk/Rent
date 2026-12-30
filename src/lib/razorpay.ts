import crypto from "node:crypto";
import type { PaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calculateRentalAvailability, lockInventoryRow } from "@/lib/inventory";
import { calculatePaymentSummary, calculateRentalAdvance } from "@/lib/payment-options";
import { createNotification, notifyAllAdmins } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { formatCurrency } from "@/lib/format";

export interface RazorpayConfig {
  configured: boolean;
  keyId: string;
  keySecret: string;
  isTestMode: boolean;
  webhookSecret: string;
}

export function getRazorpayConfig(): RazorpayConfig {
  const keyId = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || "").trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || "").trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || "").trim();
  const configured = Boolean(keyId && keySecret);
  const isTestMode = keyId.startsWith("rzp_test_");

  return {
    configured,
    keyId,
    keySecret,
    isTestMode,
    webhookSecret,
  };
}

function getAuthHeader(config: RazorpayConfig): string {
  return `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64")}`;
}

export interface RazorpayOrderResponse {
  id: string;
  entity: string;
  amount: number;
  amount_paid: number;
  amount_due: number;
  currency: string;
  receipt: string | null;
  status: string;
  notes?: Record<string, string>;
}

export interface RazorpayPaymentResponse {
  id: string;
  entity: string;
  amount: number;
  currency: string;
  status: string;
  order_id: string | null;
  method?: string;
  captured?: boolean;
  email?: string;
  contact?: string;
  error_description?: string | null;
  notes?: Record<string, string>;
}

export async function createRazorpayOrder(input: {
  amountInr: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderResponse> {
  const config = getRazorpayConfig();
  if (!config.configured) {
    throw new Error(
      "Razorpay API keys are not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in the server environment."
    );
  }

  const amountPaise = Math.round(Number(input.amountInr) * 100);
  if (!Number.isFinite(amountPaise) || amountPaise < 100) {
    throw new Error("Razorpay order amount must be at least ₹1.00.");
  }

  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: getAuthHeader(config),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: amountPaise,
      currency: "INR",
      receipt: input.receipt.slice(0, 40),
      notes: input.notes ?? {},
    }),
    cache: "no-store",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    const desc =
      data?.error?.description || data?.error?.reason || `Razorpay order creation failed (HTTP ${res.status}).`;
    throw new Error(desc);
  }

  return data as RazorpayOrderResponse;
}

export async function fetchRazorpayPayment(paymentId: string): Promise<RazorpayPaymentResponse> {
  const config = getRazorpayConfig();
  if (!config.configured) {
    throw new Error("Razorpay API keys are not configured.");
  }

  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
    {
      method: "GET",
      headers: {
        Authorization: getAuthHeader(config),
      },
      cache: "no-store",
    }
  );

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.id) {
    const desc =
      data?.error?.description || `Unable to verify Razorpay payment details (HTTP ${res.status}).`;
    throw new Error(desc);
  }

  return data as RazorpayPaymentResponse;
}

function timingSafeEqualHex(expectedHex: string, actualHex: string): boolean {
  try {
    const a = Buffer.from(expectedHex, "utf8");
    const b = Buffer.from(actualHex, "utf8");
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function verifyRazorpayPaymentSignature(input: {
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const config = getRazorpayConfig();
  if (!config.configured) return false;
  if (!input.orderId || !input.paymentId || !input.signature) return false;

  const expected = crypto
    .createHmac("sha256", config.keySecret)
    .update(`${input.orderId}|${input.paymentId}`)
    .digest("hex");

  return timingSafeEqualHex(expected, input.signature);
}

export function verifyRazorpayWebhookSignature(rawBody: string, signature: string): boolean {
  const config = getRazorpayConfig();
  if (!config.webhookSecret || !signature) return false;

  const expected = crypto
    .createHmac("sha256", config.webhookSecret)
    .update(rawBody)
    .digest("hex");

  return timingSafeEqualHex(expected, signature);
}

export function mapRazorpayMethodToEnum(method?: string): PaymentMethod {
  switch ((method || "").toLowerCase()) {
    case "upi":
      return "UPI";
    case "netbanking":
      return "BANK_NEFT_RTGS";
    default:
      return "CARD_GATEWAY";
  }
}

const POST_CONFIRM_STATUSES = new Set([
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "RENTAL_ACTIVE",
  "RETURNED",
  "COMPLETED",
]);

export const RAZORPAY_BALANCE_ALLOWED_STATUSES = new Set([
  "APPROVED_PAYMENT_PENDING",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "RENTAL_ACTIVE",
  "RETURNED",
]);

export async function finalizeVerifiedRazorpayPayment(input: {
  bookingId: string;
  actorUserId: string;
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpayMethod?: string;
  amountPaise: number;
  paymentPlan: "FULL" | "ADVANCE" | "BALANCE";
  isTestMode: boolean;
  source: "CHECKOUT" | "WEBHOOK";
}): Promise<{
  alreadyProcessed: boolean;
  paymentId: string;
  amount: number;
  bookingStatus: string;
  remainingBalance: number;
}> {
  const amountInr = Math.round(input.amountPaise) / 100;
  const methodEnum = mapRazorpayMethodToEnum(input.razorpayMethod);
  const modeTag = input.isTestMode ? "Razorpay Test Mode" : "Razorpay";

  return prisma.$transaction(
    async (tx) => {
      // Idempotency guard: never record the same Razorpay payment twice
      const existing = await tx.payment.findFirst({
        where: { transactionReference: input.razorpayPaymentId },
      });
      if (existing) {
        const b = await tx.bookingRequest.findUnique({
          where: { id: existing.bookingRequestId },
          include: { quotation: true, payments: true },
        });
        const total = b?.quotation ? Number(b.quotation.totalPayable) : Number(existing.amount);
        const sum = calculatePaymentSummary(
          total,
          (b?.payments ?? []).map((p) => ({ amount: Number(p.amount), status: p.status }))
        );
        return {
          alreadyProcessed: true,
          paymentId: existing.id,
          amount: Number(existing.amount),
          bookingStatus: b?.status ?? "CONFIRMED",
          remainingBalance: sum.remainingBalance,
        };
      }

      const booking = await tx.bookingRequest.findUnique({
        where: { id: input.bookingId },
        include: {
          items: true,
          rentalDetail: true,
          quotation: { select: { totalPayable: true } },
          payments: { select: { id: true, amount: true, status: true } },
        },
      });

      if (!booking) {
        throw new Error("Booking not found.");
      }
      if (!booking.quotation) {
        throw new Error("Quotation is not available for this booking.");
      }

      const fullTotal = Number(booking.quotation.totalPayable);
      const beforeSummary = calculatePaymentSummary(
        fullTotal,
        booking.payments.map((p) => ({ amount: Number(p.amount), status: p.status }))
      );

      const alreadyConfirmed =
        Boolean(booking.confirmedAt) ||
        POST_CONFIRM_STATUSES.has(booking.status) ||
        booking.payments.some((p) => p.status === "PAYMENT_VERIFIED");

      // Commit inventory ONLY on first confirmation (never double-allocate on remaining balance payment!)
      if (!alreadyConfirmed) {
        for (const item of booking.items) {
          const inv = await lockInventoryRow(tx, item.productId);

          if (booking.bookingType === "BUY") {
            if (inv.reservedQuantity >= item.quantity) {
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
                  `Insufficient stock to confirm sale for ${booking.requestCode}. Please contact support for refund.`
                );
              }
              await tx.inventory.update({
                where: { id: inv.id },
                data: {
                  availableQuantity: { decrement: item.quantity },
                  soldQuantity: { increment: item.quantity },
                },
              });
            }

            await tx.inventoryTransaction.create({
              data: {
                inventoryId: inv.id,
                bookingRequestId: booking.id,
                type: "SELL",
                quantityDelta: -item.quantity,
                previousAvailable: inv.availableQuantity,
                newAvailable: inv.availableQuantity,
                notes: `Committed sale allocation on verified ${modeTag} payment (${input.razorpayPaymentId}) for ${booking.requestCode}`,
                performedById: input.actorUserId,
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
                notes: `Committed rental allocation on verified ${modeTag} payment (${input.razorpayPaymentId}) for ${booking.requestCode}`,
                performedById: input.actorUserId,
              },
            });
          }
        }
      }

      const split = calculateRentalAdvance(fullTotal);
      const planLabel =
        input.paymentPlan === "BALANCE"
          ? `[${modeTag} · Remaining Balance Payment — Paid ${formatCurrency(
              beforeSummary.verifiedPaid
            )} previously]`
          : booking.bookingType === "RENT" && input.paymentPlan === "ADVANCE"
          ? `[${modeTag} · Rental Advance ${split.advancePercent}% — Balance ${formatCurrency(
              split.balanceAmount
            )} due after confirmation]`
          : booking.bookingType === "RENT"
          ? `[${modeTag} · Rental Full Payment 100%]`
          : `[${modeTag} · Full Purchase Payment]`;

      const createdPayment = await tx.payment.create({
        data: {
          bookingRequestId: booking.id,
          amount: amountInr,
          method: methodEnum,
          status: "PAYMENT_VERIFIED",
          transactionReference: input.razorpayPaymentId,
          remarks: `${planLabel} Order: ${input.razorpayOrderId}${
            input.razorpayMethod ? ` · Channel: ${input.razorpayMethod.toUpperCase()}` : ""
          }`,
          verifiedById: input.actorUserId,
          verifiedAt: new Date(),
        },
      });

      // Remove empty AWAITING_PAYMENT placeholder rows now that payment is verified
      await tx.payment.deleteMany({
        where: {
          bookingRequestId: booking.id,
          status: "AWAITING_PAYMENT",
          transactionReference: null,
        },
      });

      const afterSummary = calculatePaymentSummary(fullTotal, [
        ...booking.payments.map((p) => ({ amount: Number(p.amount), status: p.status })),
        { amount: amountInr, status: "PAYMENT_VERIFIED" },
      ]);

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
          remarks: `Booking confirmed via ${modeTag}; queued for fulfilment.`,
          updatedById: input.actorUserId,
        },
      });

      await tx.bookingStatusHistory.create({
        data: {
          bookingRequestId: booking.id,
          fromStatus: booking.status,
          toStatus: nextBookingStatus,
          changedById: input.actorUserId,
          note: `${modeTag} payment verified automatically (${formatCurrency(amountInr)}, Ref: ${
            input.razorpayPaymentId
          }, Order: ${input.razorpayOrderId}).${
            afterSummary.remainingBalance > 0
              ? ` Remaining balance due: ${formatCurrency(afterSummary.remainingBalance)}.`
              : " Paid in full."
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
            ? afterSummary.isFullyPaid
              ? "Razorpay Balance Verified — Paid in Full"
              : "Razorpay Payment Verified"
            : afterSummary.remainingBalance > 0
            ? "Advance Verified via Razorpay — Booking Confirmed"
            : "Payment Verified via Razorpay & Booking Confirmed",
          message: `Your ${modeTag} payment of ${formatCurrency(amountInr)} (Ref: ${
            input.razorpayPaymentId
          }) for ${booking.requestCode} is verified.${
            afterSummary.remainingBalance > 0
              ? ` Remaining balance due: ${formatCurrency(afterSummary.remainingBalance)}.`
              : " Your booking is paid in full and queued for fulfilment."
          }`,
        },
        tx
      );

      await notifyAllAdmins(
        {
          bookingRequestId: booking.id,
          type: "PAYMENT_VERIFIED",
          title: `${modeTag} Payment Verified (${booking.requestCode})`,
          message: `${booking.customerName} completed ${formatCurrency(
            amountInr
          )} via ${modeTag} (${(input.razorpayMethod || "card").toUpperCase()}, Ref: ${
            input.razorpayPaymentId
          }) for ${booking.requestCode}.${
            afterSummary.remainingBalance > 0
              ? ` Balance remaining: ${formatCurrency(afterSummary.remainingBalance)}.`
              : " Paid in full."
          }`,
        },
        tx
      );

      await writeAuditLog(
        {
          actorId: input.actorUserId,
          action: alreadyConfirmed
            ? "RAZORPAY_BALANCE_VERIFIED"
            : "RAZORPAY_PAYMENT_VERIFIED_CONFIRMED",
          entityType: "PAYMENT",
          entityId: createdPayment.id,
          metadata: {
            bookingId: booking.id,
            requestCode: booking.requestCode,
            razorpayOrderId: input.razorpayOrderId,
            razorpayPaymentId: input.razorpayPaymentId,
            razorpayMethod: input.razorpayMethod ?? null,
            amountInr,
            isTestMode: input.isTestMode,
            source: input.source,
            remainingBalance: afterSummary.remainingBalance,
          },
        },
        tx
      );

      return {
        alreadyProcessed: false,
        paymentId: createdPayment.id,
        amount: amountInr,
        bookingStatus: nextBookingStatus,
        remainingBalance: afterSummary.remainingBalance,
      };
    },
    { isolationLevel: "ReadCommitted" }
  );
}
