import { NextResponse } from "next/server";
import { z } from "zod";
import { addHours, differenceInCalendarDays } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { getSetting, DEFAULT_PAYMENT_SETTINGS, type PaymentSettings } from "@/lib/settings";
import { calculateBillingMultiplier } from "@/lib/quotation-calc";
import {
  BASE_HEIGHT_FT,
  BASE_WIDTH_FT,
  buildCustomMeasurementNote,
  calculateCustomTotal,
  computeMeasurementPricing,
  round2,
} from "@/lib/measurements";
import { generateRequestCode } from "@/lib/format";
import { createNotification, notifyAllAdmins } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";

const customQuotationRequestSchema = z.object({
  productId: z.string().min(1, "Product is required"),
  mode: z.enum(["BUY", "RENT"]).optional().default("RENT"),
  width: z.coerce.number().positive("Width must be greater than 0").max(500000),
  height: z.coerce.number().positive("Height must be greater than 0").max(500000),
  unit: z.enum(["ft", "mm"]).optional().default("ft"),
  quantity: z.coerce.number().int().min(1, "Quantity must be at least 1").max(10000),
  startDate: z.string().trim().optional(),
  endDate: z.string().trim().optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export async function POST(request: Request) {
  try {
    const session = await requireAuth();
    const ip = getClientIp(request);

    const rl = checkRateLimit(`custom-quote:${session.userId}:${ip}`, 20, 60 * 1000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: `Too many quotation requests. Retry in ${rl.retryAfterSeconds}s.` },
        { status: 429 }
      );
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = customQuotationRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid quotation parameters." },
        { status: 400 }
      );
    }
    const data = parsed.data;

    if (data.mode !== "RENT") {
      return NextResponse.json(
        { error: "Customized size quotations apply to rental bookings only." },
        { status: 400 }
      );
    }

    // Authoritative server-side calculation using official 1.05 ft × 0.54 ft = ₹125 rental standard
    const pricing = computeMeasurementPricing({
      width: data.width,
      height: data.height,
      unit: data.unit,
    });
    if (!pricing) {
      return NextResponse.json(
        { error: "Please enter valid positive width and height measurements." },
        { status: 400 }
      );
    }

    const paymentSettings = await getSetting<PaymentSettings>(
      "payment",
      DEFAULT_PAYMENT_SETTINGS
    );
    const taxRatePercent = Math.max(0, Number(paymentSettings.defaultTaxRatePercent) || 0);

    const [product, dbUser] = await Promise.all([
      prisma.product.findFirst({
        where: { isActive: true, OR: [{ id: data.productId }, { slug: data.productId }] },
        select: {
          id: true,
          sku: true,
          name: true,
          slug: true,
          buyEnabled: true,
          rentEnabled: true,
          rentalBasis: true,
          securityDeposit: true,
        },
      }),
      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }], take: 1 },
        },
      }),
    ]);

    if (!product) {
      return NextResponse.json({ error: "Selected product not found." }, { status: 404 });
    }
    if (!product.rentEnabled) {
      return NextResponse.json(
        { error: "Rental is not enabled for this product." },
        { status: 400 }
      );
    }
    if (!dbUser) {
      return NextResponse.json({ error: "Customer account not found." }, { status: 404 });
    }

    let parsedStart: Date | null = null;
    let parsedEnd: Date | null = null;
    let durationDays = 1;
    if (data.startDate && data.endDate) {
      const s = new Date(data.startDate);
      const e = new Date(data.endDate);
      if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && e > s) {
        parsedStart = s;
        parsedEnd = e;
        durationDays = Math.max(1, differenceInCalendarDays(e, s));
      }
    }
    const multiplier =
      parsedStart && parsedEnd
        ? calculateBillingMultiplier(product.rentalBasis, durationDays)
        : 1;
    const subtotal = round2(calculateCustomTotal(pricing.unitPrice, data.quantity) * multiplier);
    const taxAmount = round2((subtotal * taxRatePercent) / 100);
    const securityDeposit =
      product.securityDeposit !== null
        ? round2(Number(product.securityDeposit) * data.quantity)
        : 0;
    const totalPayable = round2(subtotal + taxAmount + securityDeposit);

    const defaultAddr = dbUser.addresses[0];
    const customNote = buildCustomMeasurementNote(pricing, data.quantity, subtotal);
    const combinedNotes = [customNote, data.notes?.trim() || ""].filter(Boolean).join(" ");
    const requestCode = generateRequestCode("RENT");

    const booking = await prisma.$transaction(async (tx) => {
      const created = await tx.bookingRequest.create({
        data: {
          requestCode,
          userId: dbUser.id,
          bookingType: "RENT",
          status: "PENDING_ADMIN_VERIFICATION",
          paymentStatus: "NOT_INITIATED",
          customerName: dbUser.fullName,
          customerEmail: dbUser.email,
          customerPhone: dbUser.phone || "—",
          deliveryAddress:
            [defaultAddr?.line1, defaultAddr?.line2].filter(Boolean).join(", ") ||
            "To be confirmed during approval",
          city: defaultAddr?.city || "—",
          state: defaultAddr?.state || "—",
          postalCode: defaultAddr?.postalCode || "—",
          notes: combinedNotes,
          items: {
            create: {
              productId: product.id,
              quantity: data.quantity,
              unitPrice: pricing.unitPrice,
              securityDeposit: securityDeposit || null,
              lineTotal: subtotal,
            },
          },
          ...(parsedStart && parsedEnd
            ? {
                rentalDetail: {
                  create: {
                    startDate: parsedStart,
                    endDate: parsedEnd,
                    durationDays,
                  },
                },
              }
            : {}),
          quotation: {
            create: {
              subtotal,
              taxAmount,
              deliveryCharge: 0,
              securityDeposit,
              discountAmount: 0,
              totalPayable,
              paymentInstructions: paymentSettings.defaultInstructions,
              paymentDeadline: addHours(new Date(), paymentSettings.defaultDeadlineHours),
              notes: customNote,
              issuedById: dbUser.id,
            },
          },
          statusHistory: {
            create: {
              toStatus: "PENDING_ADMIN_VERIFICATION",
              changedById: dbUser.id,
              note: `Customized rental quotation submitted: ${pricing.summaryLabel}, Qty ${data.quantity}${
                parsedStart && parsedEnd ? `, ${durationDays}d (${multiplier} period)` : ""
              }, Unit INR ${pricing.unitPrice.toFixed(2)}, Subtotal INR ${subtotal.toFixed(2)}.`,
            },
          },
        },
      });

      await createNotification(
        {
          userId: dbUser.id,
          bookingRequestId: created.id,
          audience: "CUSTOMER",
          type: "BOOKING_SUBMITTED",
          title: `Customized Quotation Submitted (${requestCode})`,
          message: `Your customized quotation for ${product.name} (${pricing.summaryLabel}, Qty ${data.quantity}) totals INR ${subtotal.toFixed(
            2
          )} excl. GST (INR ${totalPayable.toFixed(2)} incl. GST). An administrator will review it shortly.`,
        },
        tx
      );

      await notifyAllAdmins(
        {
          bookingRequestId: created.id,
          type: "ADMIN_NEW_BOOKING",
          title: `New Customized Quotation (${requestCode})`,
          message: `${dbUser.fullName} requested a customized quotation for ${product.sku}: ${pricing.summaryLabel}, Qty ${data.quantity}, Total INR ${totalPayable.toFixed(
            2
          )} (incl. GST).`,
        },
        tx
      );

      await writeAuditLog(
        {
          actorId: dbUser.id,
          action: "CUSTOM_QUOTATION_SUBMITTED",
          entityType: "BOOKING_REQUEST",
          entityId: created.id,
          ipAddress: ip,
          metadata: {
            requestCode,
            productId: product.id,
            sku: product.sku,
            unit: pricing.unit,
            inputWidth: pricing.inputWidth,
            inputHeight: pricing.inputHeight,
            widthMm: pricing.widthMm,
            heightMm: pricing.heightMm,
            areaMm2: pricing.areaMm2,
            baseStandard: `${BASE_WIDTH_FT}x${BASE_HEIGHT_FT} ft = INR ${pricing.baseAmount}`,
            unitPrice: pricing.unitPrice,
            quantity: data.quantity,
            durationDays,
            multiplier,
            subtotal,
            taxAmount,
            securityDeposit,
            totalPayable,
          },
        },
        tx
      );

      return created;
    });

    const qp = new URLSearchParams({
      bookingId: booking.id,
    });

    return NextResponse.json(
      {
        ok: true,
        bookingId: booking.id,
        requestCode: booking.requestCode,
        pricing: {
          ...pricing,
          quantity: data.quantity,
          subtotal,
          taxRatePercent,
          taxAmount,
          totalPayable,
        },
        previewUrl: `/quotation?${qp.toString()}`,
        pdfUrl: `/api/quotation/preview?${qp.toString()}&download=1`,
        adminUrl: `/admin/bookings/${booking.id}`,
        message: "Customized quotation request saved and sent to administrator for review.",
      },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
