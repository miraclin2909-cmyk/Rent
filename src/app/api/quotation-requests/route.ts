import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { getSetting, DEFAULT_PAYMENT_SETTINGS, type PaymentSettings } from "@/lib/settings";
import { calculateRentalAvailability } from "@/lib/inventory";
import { createNotification, notifyAllAdmins } from "@/lib/notifications";
import {
  calculateInclusiveRentalDays,
  getTodayDateString,
  parseDateOnlyUtc,
} from "@/lib/rental-dates";
import {
  BASE_AMOUNT_INR,
  BASE_HEIGHT_FT,
  BASE_WIDTH_FT,
  computeMeasurementPricing,
} from "@/lib/measurements";
import { computeDailyRentalRateForSize } from "@/lib/product-dimensions";
import { getProductDimensionConfig } from "@/lib/product-dimensions-server";
import {
  createQuotationRequest,
  generateQuotationCode,
  listQuotationRequests,
  round2,
} from "@/lib/quotation-requests-store";

const purchaseSchema = z.object({
  requestType: z.literal("PURCHASE"),
  productId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(10000),
  deliveryAddress: z.string().trim().min(5, "Delivery address is required").max(500),
  pincode: z.string().trim().regex(/^\d{6}$/, "Please enter a valid 6-digit pincode"),
  customerName: z.string().trim().min(2).max(120),
  customerEmail: z.string().trim().email().toLowerCase(),
  customerPhone: z.string().trim().max(30).optional().or(z.literal("")),
  companyName: z.string().trim().max(120).optional().or(z.literal("")),
  customerNotes: z.string().trim().max(1000).optional().or(z.literal("")),
});

const rentalSchema = z.object({
  requestType: z.literal("RENTAL"),
  productId: z.string().min(1),
  quantity: z.coerce.number().int().min(1).max(10000),
  startDate: z.string().min(1, "Start date is required"),
  endDate: z.string().min(1, "End date is required"),
  width: z.coerce.number().positive().max(500000).optional(),
  height: z.coerce.number().positive().max(500000).optional(),
  measurementUnit: z.enum(["ft", "mm"]).default("ft"),
  eventLocation: z.string().trim().min(5, "Address / event location is required").max(300),
  pincode: z.string().trim().regex(/^\d{6}$/, "Please enter a valid 6-digit pincode"),
  customerName: z.string().trim().min(2).max(120),
  customerEmail: z.string().trim().email().toLowerCase(),
  customerPhone: z.string().trim().max(30).optional().or(z.literal("")),
  companyName: z.string().trim().max(120).optional().or(z.literal("")),
  customerNotes: z.string().trim().max(1000).optional().or(z.literal("")),
});

const requestSchema = z.discriminatedUnion("requestType", [
  purchaseSchema,
  rentalSchema,
]);

export async function GET() {
  try {
    const session = await getSession().catch(() => null);
    if (!session) {
      return NextResponse.json({ error: "Please sign in to view your quotations." }, { status: 401 });
    }
    const quotations = await listQuotationRequests({ userId: session.userId });
    return NextResponse.json({ quotations });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getSession().catch(() => null);
    if (!session) {
      return NextResponse.json(
        { error: "Please sign in to submit a quotation request." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const data = requestSchema.parse(body);

    const [product, paymentSettings] = await Promise.all([
      prisma.product.findFirst({
        where: { isActive: true, OR: [{ id: data.productId }, { slug: data.productId }] },
        include: {
          images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
          inventory: true,
        },
      }),
      getSetting<PaymentSettings>("payment", DEFAULT_PAYMENT_SETTINGS),
    ]);

    if (!product) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const taxRatePercent = Math.max(0, Number(paymentSettings.defaultTaxRatePercent) || 18);
    const productImageUrl = product.images[0]?.url || "/images/product-1.jpg";

    if (data.requestType === "PURCHASE") {
      if (!product.buyEnabled) {
        return NextResponse.json(
          { error: "Purchase is currently disabled for this product." },
          { status: 400 }
        );
      }
      const available = product.inventory?.availableQuantity ?? 0;
      if (available <= 0 || data.quantity > available) {
        return NextResponse.json(
          { error: `Only ${available} unit(s) are currently available for purchase.` },
          { status: 400 }
        );
      }

      const unitPrice = product.buyPrice !== null ? Number(product.buyPrice) : 0;
      if (unitPrice <= 0) {
        return NextResponse.json(
          { error: "Purchase price is not configured for this product." },
          { status: 400 }
        );
      }

      const subtotal = round2(unitPrice * data.quantity);
      const taxAmount = round2((subtotal * taxRatePercent) / 100);
      const total = round2(subtotal + taxAmount);
      const requestCode = generateQuotationCode("PURCHASE");

      const created = await createQuotationRequest({
        requestCode,
        requestType: "PURCHASE",
        status: "PENDING_ADMIN_REVIEW",
        userId: session.userId,
        customerName: data.customerName,
        customerEmail: data.customerEmail,
        customerPhone: data.customerPhone || null,
        companyName: data.companyName || null,
        productId: product.id,
        productSlug: product.slug,
        productSku: product.sku,
        productName: product.name,
        productImageUrl,
        quantity: data.quantity,
        requestedUnitPrice: unitPrice,
        confirmedUnitPrice: null,
        startDate: null,
        endDate: null,
        rentalDays: null,
        eventLocation: null,
        deliveryAddress: data.deliveryAddress,
        pincode: data.pincode,
        standardWidthFt: null,
        standardHeightFt: null,
        measurementUnit: null,
        requestedWidth: null,
        requestedHeight: null,
        standardUnitsCount: null,
        dailyRatePerStandardUnit: null,
        confirmedDailyRate: null,
        estimatedSubtotal: subtotal,
        taxRatePercent,
        estimatedTaxAmount: taxAmount,
        estimatedTotal: total,
        confirmedSubtotal: null,
        confirmedTaxAmount: null,
        confirmedSecurityDeposit: null, // Never include security deposit on purchase quotations
        confirmedTotal: null,
        customerNotes: data.customerNotes || null,
        adminRemarks: null,
        reviewedById: null,
        reviewedAt: null,
      });

      await Promise.allSettled([
        createNotification({
          userId: session.userId,
          quotationRequestId: created.id,
          quotationRequestCode: created.requestCode,
          audience: "CUSTOMER",
          type: "QUOTATION_REQUEST_SUBMITTED",
          title: `Purchase Quotation Requested (${requestCode})`,
          message: `Your purchase quotation request for ${product.name} (Qty ${data.quantity}) has been submitted for administrator review.`,
        }),
        notifyAllAdmins({
          quotationRequestId: created.id,
          quotationRequestCode: created.requestCode,
          type: "NEW_QUOTATION_REQUEST",
          title: `New Purchase Quotation (${requestCode})`,
          message: `${data.customerName} requested a purchase quotation for ${product.sku} (Qty ${data.quantity}).`,
        }),
      ]);

      return NextResponse.json({ quotation: created }, { status: 201 });
    }

    // RENTAL QUOTATION REQUEST
    if (!product.rentEnabled) {
      return NextResponse.json(
        { error: "Rental is currently disabled for this product." },
        { status: 400 }
      );
    }

    const todayStr = getTodayDateString("Asia/Kolkata");
    const today = parseDateOnlyUtc(todayStr)!;
    const start = parseDateOnlyUtc(data.startDate);
    const end = parseDateOnlyUtc(data.endDate);
    if (!start || start < today) {
      return NextResponse.json(
        { error: "Rental start date cannot be in the past." },
        { status: 400 }
      );
    }
    if (!end || end < start) {
      return NextResponse.json(
        { error: "Rental end date cannot be earlier than the start date." },
        { status: 400 }
      );
    }

    const minQty = product.minRentalQty ?? 1;
    const maxQty = product.maxRentalQty ?? 1000;
    if (data.quantity < minQty || data.quantity > maxQty) {
      return NextResponse.json(
        { error: `Rental quantity must be between ${minQty} and ${maxQty}.` },
        { status: 400 }
      );
    }

    const availability = await calculateRentalAvailability(prisma, product.id, start, end);
    if (data.quantity > availability.availableForWindow) {
      return NextResponse.json(
        {
          error: `Only ${availability.availableForWindow} unit(s) available for the selected dates (incl. ${availability.bufferDays}d buffer).`,
        },
        { status: 400 }
      );
    }

    const rentalDays = calculateInclusiveRentalDays(start, end);
    const dimConfig = await getProductDimensionConfig(product.id);
    const stdOpt = dimConfig.options.length > 0 ? dimConfig.options[0] : null;

    const width = stdOpt ? stdOpt.width : data.width ?? BASE_WIDTH_FT;
    const height = stdOpt ? stdOpt.height : data.height ?? BASE_HEIGHT_FT;
    const measurementUnit = stdOpt ? stdOpt.unit : data.measurementUnit;
    const pricing = computeMeasurementPricing({
      width,
      height,
      unit: measurementUnit,
    });
    if (!pricing) {
      return NextResponse.json(
        { error: "Please enter valid positive rental dimensions." },
        { status: 400 }
      );
    }

    // For standard catalog products: 1 unit = 1 product of that standard size at its calculated daily rate.
    const isStandardProduct = Boolean(stdOpt);
    const dailyRatePerStandardUnit = isStandardProduct
      ? computeDailyRentalRateForSize(stdOpt)
      : BASE_AMOUNT_INR;
    const standardUnitsCount = isStandardProduct ? 1 : pricing.areaRatio;
    const standardWidthFt = stdOpt ? stdOpt.width : BASE_WIDTH_FT;
    const standardHeightFt = stdOpt ? stdOpt.height : BASE_HEIGHT_FT;
    // Rental Amount = Daily Rate × Units × Number of Rental Days × Quantity
    const estimatedSubtotal = round2(
      dailyRatePerStandardUnit * standardUnitsCount * rentalDays * data.quantity
    );
    const estimatedTaxAmount = round2((estimatedSubtotal * taxRatePercent) / 100);
    const estimatedTotal = round2(estimatedSubtotal + estimatedTaxAmount);
    const requestCode = generateQuotationCode("RENTAL");

    const created = await createQuotationRequest({
      requestCode,
      requestType: "RENTAL",
      status: "PENDING_ADMIN_REVIEW",
      userId: session.userId,
      customerName: data.customerName,
      customerEmail: data.customerEmail,
      customerPhone: data.customerPhone || null,
      companyName: data.companyName || null,
      productId: product.id,
      productSlug: product.slug,
      productSku: product.sku,
      productName: product.name,
      productImageUrl,
      quantity: data.quantity,
      requestedUnitPrice: isStandardProduct ? dailyRatePerStandardUnit : pricing.unitPrice,
      confirmedUnitPrice: null,
      startDate: data.startDate,
      endDate: data.endDate,
      rentalDays,
      eventLocation: data.eventLocation,
      deliveryAddress: data.eventLocation,
      pincode: data.pincode,
      standardWidthFt,
      standardHeightFt,
      measurementUnit: pricing.unit,
      requestedWidth: pricing.inputWidth,
      requestedHeight: pricing.inputHeight,
      standardUnitsCount,
      dailyRatePerStandardUnit,
      confirmedDailyRate: null,
      estimatedSubtotal,
      taxRatePercent,
      estimatedTaxAmount,
      estimatedTotal,
      confirmedSubtotal: null,
      confirmedTaxAmount: null,
      confirmedSecurityDeposit: null, // To be confirmed by admin
      confirmedTotal: null,
      customerNotes: data.customerNotes || null,
      adminRemarks: null,
      reviewedById: null,
      reviewedAt: null,
    });

    await Promise.allSettled([
      createNotification({
        userId: session.userId,
        quotationRequestId: created.id,
        quotationRequestCode: created.requestCode,
        audience: "CUSTOMER",
        type: "QUOTATION_REQUEST_SUBMITTED",
        title: `Rental Quotation Requested (${requestCode})`,
        message: `Your rental quotation request for ${product.name} (${rentalDays} day(s), Qty ${data.quantity}) has been submitted. Final quotation and security deposit will be confirmed by the admin.`,
      }),
      notifyAllAdmins({
        quotationRequestId: created.id,
        quotationRequestCode: created.requestCode,
        type: "NEW_QUOTATION_REQUEST",
        title: `New Rental Quotation (${requestCode})`,
        message: `${data.customerName} requested a rental quotation for ${product.sku} (${data.startDate} to ${data.endDate}, Qty ${data.quantity}).`,
      }),
    ]);

    return NextResponse.json({ quotation: created }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
