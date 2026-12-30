import { NextResponse } from "next/server";
import { differenceInCalendarDays } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { buyBookingSchema, rentBookingSchema } from "@/lib/validation";
import { generateRequestCode } from "@/lib/format";
import {
  BASE_AMOUNT_INR,
  buildCustomMeasurementNote,
  calculateCustomTotal,
  computeMeasurementPricing,
  round2,
} from "@/lib/measurements";
import { calculateRentalAvailability } from "@/lib/inventory";
import { createNotification, notifyAllAdmins } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";

const CONFIRMATION_POPUP_MESSAGE = "Your purchase will be verified and notify you soon.";

export async function GET() {
  try {
    const session = await requireAuth();

    const bookings = await prisma.bookingRequest.findMany({
      where: { userId: session.userId },
      orderBy: { createdAt: "desc" },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                sku: true,
                name: true,
                slug: true,
                buyPrice: true,
                rentPrice: true,
                rentalBasis: true,
                images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
              },
            },
          },
        },
        rentalDetail: true,
        quotation: true,
        payments: { orderBy: { createdAt: "desc" }, take: 1 },
        shipment: true,
      },
    });

    const summary = {
      total: bookings.length,
      pending: bookings.filter((b) =>
        ["PENDING_ADMIN_VERIFICATION", "PAYMENT_SUBMITTED", "PAYMENT_UNDER_VERIFICATION"].includes(
          b.status
        )
      ).length,
      approved: bookings.filter((b) => b.status === "APPROVED_PAYMENT_PENDING").length,
      confirmed: bookings.filter((b) =>
        ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "RENTAL_ACTIVE"].includes(b.status)
      ).length,
      completed: bookings.filter((b) => ["COMPLETED", "RETURNED"].includes(b.status)).length,
    };

    return NextResponse.json({
      bookings: bookings.map((b) => ({
        ...b,
        quotation: b.quotation
          ? {
              ...b.quotation,
              subtotal: Number(b.quotation.subtotal),
              taxAmount: Number(b.quotation.taxAmount),
              deliveryCharge: Number(b.quotation.deliveryCharge),
              securityDeposit: Number(b.quotation.securityDeposit),
              discountAmount: Number(b.quotation.discountAmount),
              totalPayable: Number(b.quotation.totalPayable),
            }
          : null,
      })),
      summary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

function relativeRedirect(path: string): NextResponse {
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "/my-bookings";
  return new NextResponse(null, { status: 303, headers: { Location: safePath } });
}

function appendQuery(path: string, key: string, value: string): string {
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "/my-bookings";
  const u = new URL(safePath, "http://internal.local");
  u.searchParams.set(key, value);
  return `${u.pathname}${u.search}${u.hash}`;
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  const isFormSubmit =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");

  let returnTo = "/my-bookings";

  try {
    let rawBody: Record<string, unknown> = {};
    if (isFormSubmit) {
      const fd = await request.formData();
      for (const [k, v] of fd.entries()) {
        if (typeof v === "string") rawBody[k] = v;
      }
      const rt = typeof rawBody.returnTo === "string" ? rawBody.returnTo : "";
      if (rt.startsWith("/") && !rt.startsWith("//")) returnTo = rt;
    } else {
      rawBody = await request.json();
    }

    const session = await (async () => {
      try {
        return await requireAuth();
      } catch {
        return null;
      }
    })();

    if (!session) {
      if (isFormSubmit) {
        return relativeRedirect(`/login?next=${encodeURIComponent(returnTo)}`);
      }
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const ip = getClientIp(request);

    const rl = checkRateLimit(`booking:${session.userId}:${ip}`, 20, 60 * 1000);
    if (!rl.allowed) {
      const msg = `Too many requests. Please wait ${rl.retryAfterSeconds}s.`;
      if (isFormSubmit) {
        return relativeRedirect(appendQuery(returnTo, "bookingError", msg));
      }
      return NextResponse.json({ error: msg }, { status: 429 });
    }

    const bookingType = rawBody?.bookingType === "RENT" ? "RENT" : "BUY";

    const schemaResult =
      bookingType === "RENT"
        ? rentBookingSchema.safeParse(rawBody)
        : buyBookingSchema.safeParse(rawBody);

    if (!schemaResult.success) {
      const msg = schemaResult.error.issues[0]?.message || "Please fill all required fields.";
      if (isFormSubmit) {
        return relativeRedirect(appendQuery(returnTo, "bookingError", msg));
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    const parsed = schemaResult.data;

    // Idempotency check to prevent duplicate submissions from repeated clicks/retries
    if (parsed.idempotencyKey) {
      const existing = await prisma.bookingRequest.findUnique({
        where: { idempotencyKey: parsed.idempotencyKey },
        include: { items: true, rentalDetail: true },
      });
      if (existing && existing.userId === session.userId) {
        if (isFormSubmit) {
          return relativeRedirect(appendQuery(returnTo, "submitted", existing.requestCode));
        }
        return NextResponse.json(
          {
            booking: existing,
            message: CONFIRMATION_POPUP_MESSAGE,
            deduplicated: true,
          },
          { status: 200 }
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.findUnique({
        where: { id: parsed.productId },
        include: { inventory: true },
      });

      if (!product || !product.isActive) {
        throw new Error("Selected product is not available.");
      }

      if (bookingType === "BUY" && !product.buyEnabled) {
        throw new Error("Purchasing is not enabled for this product.");
      }

      if (bookingType === "RENT" && !product.rentEnabled) {
        throw new Error("Rental is not enabled for this product.");
      }

      if (!product.inventory) {
        throw new Error("Inventory record is missing for this product.");
      }

      let startDate: Date | null = null;
      let endDate: Date | null = null;
      let durationDays = 0;

      if (bookingType === "BUY") {
        if (parsed.quantity > product.inventory.availableQuantity) {
          throw new Error(
            `Requested quantity (${parsed.quantity}) exceeds currently available stock (${product.inventory.availableQuantity}).`
          );
        }
      } else {
        const rentInput = parsed as typeof parsed & {
          startDate: string;
          endDate: string;
          eventLocation: string;
        };
        if (parsed.quantity < product.minRentalQty || parsed.quantity > product.maxRentalQty) {
          throw new Error(
            `Rental quantity must be between ${product.minRentalQty} and ${product.maxRentalQty}.`
          );
        }
        startDate = new Date(rentInput.startDate);
        endDate = new Date(rentInput.endDate);
        durationDays = Math.max(1, differenceInCalendarDays(endDate, startDate) + 1);

        const availability = await calculateRentalAvailability(
          tx,
          product.id,
          startDate,
          endDate
        );
        if (availability.availableForWindow < parsed.quantity) {
          throw new Error(
            `Insufficient fleet availability for the selected rental dates (${availability.availableForWindow} available, including ${availability.bufferDays}-day prep buffer).`
          );
        }
      }

      const useCustom =
        bookingType === "RENT" &&
        (parsed.useCustomMeasurements === true ||
          parsed.useCustomMeasurements === "true" ||
          parsed.useCustomMeasurements === "1");

      const rawW = parsed.mWid ?? parsed.mLen;
      const rawH = parsed.mHgt;
      const measurementPricing =
        useCustom && rawW && rawH
          ? computeMeasurementPricing({
              width: rawW,
              height: rawH,
              unit: parsed.mUnit ?? "ft",
            })
          : null;

      const baseUnitPrice =
        bookingType === "BUY"
          ? product.buyPrice
            ? Number(product.buyPrice)
            : null
          : BASE_AMOUNT_INR;

      const unitPrice =
        bookingType === "RENT" && measurementPricing
          ? measurementPricing.unitPrice
          : baseUnitPrice;

      const adjustedDepositPerUnit =
        bookingType === "RENT" && product.securityDeposit
          ? Number(product.securityDeposit)
          : null;

      let lineTotal: number | null = null;
      if (unitPrice !== null) {
        if (bookingType === "BUY") {
          lineTotal = round2(unitPrice * parsed.quantity);
        } else {
          const multiplier =
            product.rentalBasis === "MONTHLY"
              ? Math.max(1, Math.ceil(durationDays / 30))
              : product.rentalBasis === "WEEKLY"
              ? Math.max(1, Math.ceil(durationDays / 7))
              : durationDays;
          lineTotal = round2(unitPrice * parsed.quantity * multiplier);
        }
      }

      const customNoteTag = measurementPricing
        ? buildCustomMeasurementNote(
            measurementPricing,
            parsed.quantity,
            lineTotal ?? calculateCustomTotal(measurementPricing.unitPrice, parsed.quantity)
          )
        : "";
      const combinedNotes = [customNoteTag, parsed.notes?.trim() || ""]
        .filter(Boolean)
        .join(" ") || null;

      const requestCode = generateRequestCode(bookingType);

      const booking = await tx.bookingRequest.create({
        data: {
          requestCode,
          userId: session.userId,
          bookingType,
          status: "PENDING_ADMIN_VERIFICATION",
          paymentStatus: "NOT_INITIATED",
          customerName: parsed.customerName,
          customerEmail: parsed.customerEmail,
          customerPhone: parsed.customerPhone,
          deliveryAddress: parsed.deliveryAddress,
          city: parsed.city,
          state: parsed.state,
          postalCode: parsed.postalCode,
          eventLocation:
            bookingType === "RENT"
              ? (parsed as { eventLocation?: string }).eventLocation ?? null
              : null,
          notes: combinedNotes,
          idempotencyKey: parsed.idempotencyKey || null,
          items: {
            create: {
              productId: product.id,
              quantity: parsed.quantity,
              unitPrice,
              securityDeposit:
                adjustedDepositPerUnit !== null
                  ? adjustedDepositPerUnit * parsed.quantity
                  : null,
              lineTotal,
            },
          },
          rentalDetail:
            bookingType === "RENT" && startDate && endDate
              ? {
                  create: {
                    startDate,
                    endDate,
                    durationDays,
                    bufferDays: product.prepBufferDays,
                    eventLocation:
                      (parsed as { eventLocation?: string }).eventLocation ?? null,
                    rentalStatus: "PENDING",
                  },
                }
              : undefined,
          statusHistory: {
            create: {
              toStatus: "PENDING_ADMIN_VERIFICATION",
              changedById: session.userId,
              note: `${bookingType === "BUY" ? "Purchase" : "Rental"} request submitted by customer`,
            },
          },
        },
        include: {
          items: true,
          rentalDetail: true,
        },
      });

      await createNotification(
        {
          userId: session.userId,
          bookingRequestId: booking.id,
          audience: "CUSTOMER",
          type: "BOOKING_SUBMITTED",
          title: "Booking Request Submitted",
          message: `Request ${booking.requestCode} has been received and is pending administrator verification.`,
        },
        tx
      );

      await notifyAllAdmins(
        {
          bookingRequestId: booking.id,
          type: "NEW_BOOKING_REQUEST",
          title: `New ${bookingType === "BUY" ? "Purchase" : "Rental"} Request`,
          message: `${parsed.customerName} submitted ${booking.requestCode} (Qty: ${parsed.quantity}).`,
        },
        tx
      );

      await writeAuditLog(
        {
          actorId: session.userId,
          action: "BOOKING_REQUEST_CREATED",
          entityType: "BOOKING_REQUEST",
          entityId: booking.id,
          metadata: { requestCode: booking.requestCode, bookingType, quantity: parsed.quantity },
          ipAddress: ip,
        },
        tx
      );

      return booking;
    });

    if (isFormSubmit) {
      return relativeRedirect(appendQuery(returnTo, "submitted", result.requestCode));
    }

    return NextResponse.json(
      {
        booking: result,
        message: CONFIRMATION_POPUP_MESSAGE,
      },
      { status: 201 }
    );
  } catch (error) {
    if (isFormSubmit) {
      const msg = error instanceof Error ? error.message : "Booking submission failed.";
      return relativeRedirect(appendQuery(returnTo, "bookingError", msg));
    }
    return handleApiError(error);
  }
}
