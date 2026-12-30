import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getSession, isAdminRole } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { calculateRentalAvailability } from "@/lib/inventory";
import { notifyAllAdmins } from "@/lib/notifications";
import {
  BASE_AMOUNT_INR,
  BASE_HEIGHT_FT,
  BASE_WIDTH_FT,
  computeMeasurementPricing,
} from "@/lib/measurements";
import { computeDailyRentalRateForSize } from "@/lib/product-dimensions";
import { getProductDimensionConfig } from "@/lib/product-dimensions-server";
import {
  calculateInclusiveRentalDays,
  getTodayDateString,
  parseDateOnlyUtc,
} from "@/lib/rental-dates";
import {
  getQuotationRequestById,
  round2,
  updateQuotationRequest,
} from "@/lib/quotation-requests-store";

const editQuotationSchema = z.object({
  quantity: z.coerce.number().int().min(1).max(1000).optional(),
  startDate: z.string().trim().min(1).optional(),
  endDate: z.string().trim().min(1).optional(),
  width: z.coerce.number().positive().max(100000).optional(),
  height: z.coerce.number().positive().max(100000).optional(),
  measurementUnit: z.enum(["ft", "mm"]).optional(),
  eventLocation: z.string().trim().min(5, "Address / event location is required").max(300).optional(),
  deliveryAddress: z.string().trim().min(5, "Delivery address is required").max(500).optional(),
  pincode: z.string().trim().regex(/^\d{6}$/, "Please enter a valid 6-digit pincode").optional(),
  customerNotes: z.string().trim().max(1000).optional().or(z.literal("")),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const [customerSession, adminSession] = await Promise.all([
      getSession().catch(() => null),
      getAdminSession().catch(() => null),
    ]);

    if (!customerSession && !adminSession) {
      return NextResponse.json(
        { error: "Please sign in to view quotation details." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const quotation = await getQuotationRequestById(id);
    if (!quotation) {
      return NextResponse.json({ error: "Quotation request not found." }, { status: 404 });
    }

    const isAuthorized = Boolean(
      (adminSession && isAdminRole(adminSession.role)) ||
        (customerSession &&
          (isAdminRole(customerSession.role) || quotation.userId === customerSession.userId))
    );

    if (!isAuthorized) {
      return NextResponse.json({ error: "Quotation request not found." }, { status: 404 });
    }

    return NextResponse.json({ quotation });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession().catch(() => null);
    if (!session) {
      return NextResponse.json(
        { error: "Please sign in to edit your quotation request." },
        { status: 401 }
      );
    }

    const { id } = await context.params;
    const current = await getQuotationRequestById(id);
    if (!current || current.userId !== session.userId) {
      return NextResponse.json({ error: "Quotation request not found." }, { status: 404 });
    }

    // Strict lock: customers may ONLY edit while PENDING_ADMIN_REVIEW
    if (current.status !== "PENDING_ADMIN_REVIEW" || current.bookingRequestId) {
      return NextResponse.json(
        {
          error:
            current.status === "APPROVED_QUOTED"
              ? "This quotation has already been approved by the administrator and can no longer be edited."
              : "This quotation has already been processed by the administrator and can no longer be edited.",
        },
        { status: 409 }
      );
    }

    const body = await request.json();
    const data = editQuotationSchema.parse(body);

    const product = await prisma.product.findUnique({
      where: { id: current.productId },
      include: { inventory: true },
    });
    if (!product || !product.isActive) {
      return NextResponse.json(
        { error: "The requested product is no longer available." },
        { status: 400 }
      );
    }

    const nextQty = data.quantity ?? current.quantity;
    const taxRatePercent = current.taxRatePercent ?? 18;

    if (current.requestType === "PURCHASE") {
      const available = product.inventory?.availableQuantity ?? 0;
      if (nextQty > available) {
        return NextResponse.json(
          { error: `Only ${available} unit(s) are currently available for purchase.` },
          { status: 400 }
        );
      }

      const unitPrice = current.requestedUnitPrice;
      const estimatedSubtotal = round2(unitPrice * nextQty);
      const estimatedTaxAmount = round2((estimatedSubtotal * taxRatePercent) / 100);
      const estimatedTotal = round2(estimatedSubtotal + estimatedTaxAmount);

      const updated = await updateQuotationRequest(id, {
        quantity: nextQty,
        deliveryAddress:
          data.deliveryAddress !== undefined
            ? data.deliveryAddress
            : current.deliveryAddress ?? null,
        pincode:
          data.pincode !== undefined ? data.pincode : current.pincode ?? null,
        customerNotes:
          data.customerNotes !== undefined
            ? data.customerNotes || null
            : current.customerNotes,
        estimatedSubtotal,
        estimatedTaxAmount,
        estimatedTotal,
      });

      await Promise.allSettled([
        notifyAllAdmins({
          quotationRequestId: current.id,
          quotationRequestCode: current.requestCode,
          type: "QUOTATION_REQUEST_UPDATED",
          title: `Quotation Updated (${current.requestCode})`,
          message: `${current.customerName} updated their pending purchase quotation request (${current.productSku}, Qty ${nextQty}).`,
        }),
      ]);

      return NextResponse.json({ quotation: updated });
    }

    // RENTAL quotation edit
    const minQty = product.minRentalQty ?? 1;
    const maxQty = product.maxRentalQty ?? 1000;
    if (nextQty < minQty || nextQty > maxQty) {
      return NextResponse.json(
        { error: `Rental quantity must be between ${minQty} and ${maxQty}.` },
        { status: 400 }
      );
    }

    const nextStartStr = data.startDate ?? current.startDate ?? "";
    const nextEndStr = data.endDate ?? current.endDate ?? "";
    const today = parseDateOnlyUtc(getTodayDateString("Asia/Kolkata"))!;
    const start = parseDateOnlyUtc(nextStartStr);
    const end = parseDateOnlyUtc(nextEndStr);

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

    const availability = await calculateRentalAvailability(prisma, product.id, start, end);
    if (nextQty > availability.availableForWindow) {
      return NextResponse.json(
        {
          error: `Only ${availability.availableForWindow} unit(s) available for the selected dates (incl. ${availability.bufferDays}d buffer).`,
        },
        { status: 400 }
      );
    }

    const dimConfig = await getProductDimensionConfig(product.id);
    const stdOpt = dimConfig.options.length > 0 ? dimConfig.options[0] : null;
    const isStandardProduct = Boolean(stdOpt);

    const nextUnit = stdOpt ? stdOpt.unit : data.measurementUnit ?? current.measurementUnit ?? "ft";
    const nextWidth = stdOpt ? stdOpt.width : data.width ?? current.requestedWidth ?? BASE_WIDTH_FT;
    const nextHeight = stdOpt ? stdOpt.height : data.height ?? current.requestedHeight ?? BASE_HEIGHT_FT;
    const pricing = computeMeasurementPricing({
      width: nextWidth,
      height: nextHeight,
      unit: nextUnit,
    });
    if (!pricing) {
      return NextResponse.json(
        { error: "Please enter valid positive rental dimensions." },
        { status: 400 }
      );
    }

    const rentalDays = calculateInclusiveRentalDays(start, end);
    const dailyRatePerStandardUnit = isStandardProduct
      ? computeDailyRentalRateForSize(stdOpt)
      : current.dailyRatePerStandardUnit ?? BASE_AMOUNT_INR;
    const standardUnitsCount = isStandardProduct ? 1 : pricing.areaRatio;
    const estimatedSubtotal = round2(
      dailyRatePerStandardUnit * standardUnitsCount * rentalDays * nextQty
    );
    const estimatedTaxAmount = round2((estimatedSubtotal * taxRatePercent) / 100);
    const estimatedTotal = round2(estimatedSubtotal + estimatedTaxAmount);

    const updated = await updateQuotationRequest(id, {
      quantity: nextQty,
      startDate: nextStartStr,
      endDate: nextEndStr,
      rentalDays,
      requestedWidth: pricing.inputWidth,
      requestedHeight: pricing.inputHeight,
      measurementUnit: pricing.unit,
      standardWidthFt: stdOpt ? stdOpt.width : current.standardWidthFt ?? BASE_WIDTH_FT,
      standardHeightFt: stdOpt ? stdOpt.height : current.standardHeightFt ?? BASE_HEIGHT_FT,
      standardUnitsCount,
      dailyRatePerStandardUnit,
      requestedUnitPrice: isStandardProduct ? dailyRatePerStandardUnit : pricing.unitPrice,
      estimatedSubtotal,
      estimatedTaxAmount,
      estimatedTotal,
      eventLocation:
        data.eventLocation !== undefined
          ? data.eventLocation
          : current.eventLocation,
      deliveryAddress:
        data.eventLocation !== undefined
          ? data.eventLocation
          : current.deliveryAddress ?? current.eventLocation,
      pincode:
        data.pincode !== undefined ? data.pincode : current.pincode ?? null,
      customerNotes:
        data.customerNotes !== undefined
          ? data.customerNotes || null
          : current.customerNotes,
    });

    await Promise.allSettled([
      notifyAllAdmins({
        quotationRequestId: current.id,
        quotationRequestCode: current.requestCode,
        type: "QUOTATION_REQUEST_UPDATED",
        title: `Quotation Updated (${current.requestCode})`,
        message: `${current.customerName} updated their pending rental quotation request (${pricing.inputWidth}×${pricing.inputHeight} ${pricing.unit}, ${rentalDays}d, Qty ${nextQty}).`,
      }),
    ]);

    return NextResponse.json({ quotation: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
