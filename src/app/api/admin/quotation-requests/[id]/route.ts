import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import { createNotification } from "@/lib/notifications";
import { calculateInclusiveRentalDays } from "@/lib/rental-dates";
import {
  getQuotationRequestById,
  round2,
  updateQuotationRequest,
} from "@/lib/quotation-requests-store";
import { computeDailyRentalRateForSize } from "@/lib/product-dimensions";
import { getProductDimensionConfig } from "@/lib/product-dimensions-server";

const reviewSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  // Purchase: confirm/modify unit price (never includes security deposit)
  unitPrice: z.coerce.number().min(0).optional(),
  // Rental: confirm/modify daily rate and optional security deposit
  dailyRate: z.coerce.number().min(0).optional(),
  securityDeposit: z.coerce.number().min(0).optional(),
  // Optional discount (Purchase & Rental)
  discountType: z.enum(["AMOUNT", "PERCENT"]).optional().default("AMOUNT"),
  discountValue: z.coerce.number().min(0).optional().default(0),
  adminRemarks: z.string().trim().max(1000).optional().or(z.literal("")),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await context.params;
    const quotation = await getQuotationRequestById(id);
    if (!quotation) {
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
    const admin = await requireAdmin();
    const { id } = await context.params;
    const current = await getQuotationRequestById(id);
    if (!current) {
      return NextResponse.json({ error: "Quotation request not found." }, { status: 404 });
    }

    if (current.bookingRequestId) {
      return NextResponse.json(
        {
          error: `This quotation has already been accepted by the customer and converted to booking ${current.bookingRequestCode || current.bookingRequestId}.`,
        },
        { status: 409 }
      );
    }

    const body = await request.json();
    const data = reviewSchema.parse(body);

    if (data.decision === "REJECT") {
      if (!data.adminRemarks?.trim()) {
        return NextResponse.json(
          { error: "Please provide a reason when rejecting a quotation request." },
          { status: 400 }
        );
      }
      const updated = await updateQuotationRequest(id, {
        status: "REJECTED",
        adminRemarks: data.adminRemarks.trim(),
        reviewedById: admin.userId,
        reviewedAt: new Date().toISOString(),
      });

      await Promise.allSettled([
        createNotification({
          userId: current.userId,
          quotationRequestId: current.id,
          quotationRequestCode: current.requestCode,
          audience: "CUSTOMER",
          type: "QUOTATION_REJECTED",
          title: `Quotation Request Rejected (${current.requestCode})`,
          message: `Your ${current.requestType.toLowerCase()} quotation request ${current.requestCode} was rejected. Reason: ${data.adminRemarks.trim()}`,
        }),
      ]);

      return NextResponse.json({ quotation: updated });
    }

    // APPROVE / CONFIRM QUOTATION
    const taxRatePercent = current.taxRatePercent ?? 18;
    const discountType = data.discountType === "PERCENT" ? "PERCENT" : "AMOUNT";
    const rawDiscountValue = Math.max(0, Number(data.discountValue) || 0);
    const confirmedDiscountValue =
      discountType === "PERCENT" ? Math.min(100, round2(rawDiscountValue)) : round2(rawDiscountValue);
    let updatedPatch: Parameters<typeof updateQuotationRequest>[1];

    if (current.requestType === "PURCHASE") {
      const confirmedUnitPrice =
        data.unitPrice !== undefined && data.unitPrice > 0
          ? round2(data.unitPrice)
          : current.requestedUnitPrice;
      const confirmedSubtotal = round2(confirmedUnitPrice * current.quantity);
      const confirmedDiscountAmount =
        discountType === "PERCENT"
          ? round2((confirmedSubtotal * confirmedDiscountValue) / 100)
          : round2(Math.min(confirmedSubtotal, confirmedDiscountValue));
      const taxableSubtotal = round2(Math.max(0, confirmedSubtotal - confirmedDiscountAmount));
      const confirmedTaxAmount = round2((taxableSubtotal * taxRatePercent) / 100);
      const confirmedTotal = round2(taxableSubtotal + confirmedTaxAmount);

      updatedPatch = {
        status: "APPROVED_QUOTED",
        confirmedUnitPrice,
        confirmedSubtotal,
        confirmedDiscountType: confirmedDiscountAmount > 0 ? discountType : null,
        confirmedDiscountValue: confirmedDiscountAmount > 0 ? confirmedDiscountValue : 0,
        confirmedDiscountAmount,
        confirmedTaxAmount,
        confirmedSecurityDeposit: null, // Never include security deposit for purchase quotations
        confirmedTotal,
        adminRemarks: data.adminRemarks?.trim() || null,
        reviewedById: admin.userId,
        reviewedAt: new Date().toISOString(),
      };
    } else {
      const dimConfig = current.productId
        ? await getProductDimensionConfig(current.productId)
        : { allowCustom: false, options: [] };
      const isStandardProduct = dimConfig.options.length > 0;
      const defaultProductDailyRate =
        isStandardProduct && current.requestedWidth && current.requestedHeight
          ? computeDailyRentalRateForSize({
              width: current.requestedWidth,
              height: current.requestedHeight,
              unit: current.measurementUnit === "mm" ? "mm" : "ft",
            })
          : current.dailyRatePerStandardUnit ?? 0;
      const confirmedDailyRate =
        data.dailyRate !== undefined && data.dailyRate > 0
          ? round2(data.dailyRate)
          : defaultProductDailyRate;
      const stdUnits = isStandardProduct ? 1 : current.standardUnitsCount ?? 1;
      const days =
        current.status === "PENDING_ADMIN_REVIEW" && current.startDate && current.endDate
          ? Math.max(1, calculateInclusiveRentalDays(current.startDate, current.endDate))
          : Math.max(1, current.rentalDays ?? calculateInclusiveRentalDays(current.startDate, current.endDate));
      const confirmedSubtotal = round2(confirmedDailyRate * stdUnits * days * current.quantity);
      const confirmedDiscountAmount =
        discountType === "PERCENT"
          ? round2((confirmedSubtotal * confirmedDiscountValue) / 100)
          : round2(Math.min(confirmedSubtotal, confirmedDiscountValue));
      const taxableSubtotal = round2(Math.max(0, confirmedSubtotal - confirmedDiscountAmount));
      const confirmedTaxAmount = round2((taxableSubtotal * taxRatePercent) / 100);
      const confirmedSecurityDeposit =
        data.securityDeposit !== undefined ? round2(Math.max(0, data.securityDeposit)) : 0;
      const confirmedTotal = round2(
        taxableSubtotal + confirmedTaxAmount + confirmedSecurityDeposit
      );

      updatedPatch = {
        status: "APPROVED_QUOTED",
        rentalDays: days,
        standardUnitsCount: stdUnits,
        ...(isStandardProduct && current.requestedWidth && current.requestedHeight
          ? {
              standardWidthFt: current.requestedWidth,
              standardHeightFt: current.requestedHeight,
              dailyRatePerStandardUnit: defaultProductDailyRate,
            }
          : {}),
        confirmedDailyRate,
        confirmedSubtotal,
        confirmedDiscountType: confirmedDiscountAmount > 0 ? discountType : null,
        confirmedDiscountValue: confirmedDiscountAmount > 0 ? confirmedDiscountValue : 0,
        confirmedDiscountAmount,
        confirmedTaxAmount,
        confirmedSecurityDeposit,
        confirmedTotal,
        adminRemarks: data.adminRemarks?.trim() || null,
        reviewedById: admin.userId,
        reviewedAt: new Date().toISOString(),
      };
    }

    const updated = await updateQuotationRequest(id, updatedPatch);

    await Promise.allSettled([
      createNotification({
        userId: current.userId,
        quotationRequestId: current.id,
        quotationRequestCode: current.requestCode,
        audience: "CUSTOMER",
        type: "QUOTATION_APPROVED",
        title: `Quotation Confirmed (${current.requestCode})`,
        message: `Your ${current.requestType.toLowerCase()} quotation ${current.requestCode} has been confirmed by the administrator. Click to review details and proceed to booking.`,
      }),
    ]);

    return NextResponse.json({ quotation: updated });
  } catch (error) {
    return handleApiError(error);
  }
}
