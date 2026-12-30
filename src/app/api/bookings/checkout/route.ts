import { NextResponse } from "next/server";
import { z } from "zod";
import { differenceInCalendarDays } from "date-fns";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { getCartTokenFromRequest, loadServerCart } from "@/lib/cart-server";
import { generateRequestCode } from "@/lib/format";
import { calculateRentalAvailability } from "@/lib/inventory";
import { BASE_AMOUNT_INR } from "@/lib/measurements";
import { createNotification, notifyAllAdmins } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { handleApiError } from "@/lib/api-utils";

const CONFIRMATION_POPUP_MESSAGE = "Your purchase will be verified and notify you soon.";

function relativeRedirect(path: string, status: 303 = 303): NextResponse {
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "/cart";
  return new NextResponse(null, { status, headers: { Location: safePath } });
}

const checkoutSchema = z
  .object({
    customerName: z.string().trim().min(2, "Customer name is required").max(120),
    customerEmail: z.string().trim().email("Valid email is required").toLowerCase(),
    customerPhone: z.string().trim().min(7, "Phone number is required").max(30),
    deliveryAddress: z.string().trim().min(5, "Delivery address is required").max(500),
    city: z.string().trim().min(2, "City is required").max(100),
    state: z.string().trim().min(2, "State is required").max(100),
    postalCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Please enter a valid 6-digit pincode"),
    notes: z.string().trim().max(1000).optional().or(z.literal("")),
    idempotencyKey: z.string().trim().max(120).optional(),
    buyItems: z
      .array(
        z.object({
          productId: z.string().min(1),
          quantity: z.coerce.number().int().min(1).max(1000),
        })
      )
      .default([]),
    rentItems: z
      .array(
        z.object({
          productId: z.string().min(1),
          quantity: z.coerce.number().int().min(1).max(1000),
          startDate: z.string().min(1, "Start date is required"),
          endDate: z.string().min(1, "End date is required"),
          eventLocation: z.string().trim().min(2, "Event/use location is required").max(300),
        })
      )
      .default([]),
  })
  .superRefine((data, ctx) => {
    if (data.buyItems.length === 0 && data.rentItems.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["buyItems"],
        message: "Cart is empty. Add at least one Buy or Rent item.",
      });
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    data.rentItems.forEach((item, idx) => {
      const start = new Date(item.startDate);
      const end = new Date(item.endDate);
      if (Number.isNaN(start.getTime()) || start < today) {
        ctx.addIssue({
          code: "custom",
          path: ["rentItems", idx, "startDate"],
          message: `Rental item #${idx + 1}: start date cannot be in the past`,
        });
      }
      if (Number.isNaN(end.getTime()) || end < start) {
        ctx.addIssue({
          code: "custom",
          path: ["rentItems", idx, "endDate"],
          message: `Rental item #${idx + 1}: end date cannot be earlier than start date`,
        });
      }
    });
  });

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  const isFormSubmit =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");

  try {
    const session = await getSession().catch(() => null);
    if (!session) {
      if (isFormSubmit) return relativeRedirect("/login?next=/cart", 303);
      return NextResponse.json({ error: "Please sign in to checkout." }, { status: 401 });
    }

    const ip = getClientIp(request);
    const cartToken = getCartTokenFromRequest(request);

    const rl = checkRateLimit(`checkout:${session.userId}:${ip}`, 15, 60 * 1000);
    if (!rl.allowed) {
      const msg = `Too many checkout attempts. Please wait ${rl.retryAfterSeconds}s.`;
      if (isFormSubmit) return relativeRedirect(`/cart?checkoutError=${encodeURIComponent(msg)}`, 303);
      return NextResponse.json({ error: msg }, { status: 429 });
    }

    let rawBody: Record<string, unknown>;
    if (isFormSubmit) {
      const fd = await request.formData();
      const dbCart = await loadServerCart(cartToken, session.userId);
      rawBody = {
        customerName: String(fd.get("customerName") || session.fullName || ""),
        customerEmail: String(fd.get("customerEmail") || session.email || ""),
        customerPhone: String(fd.get("customerPhone") || ""),
        deliveryAddress: String(fd.get("deliveryAddress") || ""),
        city: String(fd.get("city") || ""),
        state: String(fd.get("state") || ""),
        postalCode: String(fd.get("postalCode") || ""),
        notes: String(fd.get("notes") || ""),
        idempotencyKey: String(fd.get("idempotencyKey") || "") || undefined,
        buyItems: dbCart
          .filter((i) => i.mode === "BUY")
          .map((i) => ({ productId: i.productId, quantity: i.quantity })),
        rentItems: dbCart
          .filter((i) => i.mode === "RENT")
          .map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            startDate: i.startDate || "",
            endDate: i.endDate || "",
            eventLocation: i.eventLocation || "<SITE_LOCATION>",
          })),
      };
    } else {
      rawBody = await request.json();
    }

    const parsed = checkoutSchema.safeParse(rawBody);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Please check all required checkout fields.";
      if (isFormSubmit) return relativeRedirect(`/cart?checkoutError=${encodeURIComponent(msg)}`, 303);
      return NextResponse.json({ error: msg }, { status: 400 });
    }
    const data = parsed.data;

    const createdBookings = await prisma.$transaction(async (tx) => {
      const results: Array<{ id: string; requestCode: string; bookingType: "BUY" | "RENT" }> = [];

      // 1. Consolidate all BUY items into one multi-item Purchase BookingRequest
      if (data.buyItems.length > 0) {
        // Merge duplicate productIds safely
        const qtyMap = new Map<string, number>();
        for (const bi of data.buyItems) {
          qtyMap.set(bi.productId, (qtyMap.get(bi.productId) ?? 0) + bi.quantity);
        }

        const buyIdemp = data.idempotencyKey ? `${data.idempotencyKey}:BUY` : null;
        if (buyIdemp) {
          const dup = await tx.bookingRequest.findUnique({ where: { idempotencyKey: buyIdemp } });
          if (dup && dup.userId === session.userId) {
            results.push({ id: dup.id, requestCode: dup.requestCode, bookingType: "BUY" });
            qtyMap.clear();
          }
        }

        if (qtyMap.size > 0) {
          const bookingItemsData: Array<{
            productId: string;
            quantity: number;
            unitPrice: number | null;
            lineTotal: number | null;
          }> = [];

          for (const [productId, quantity] of qtyMap.entries()) {
            const product = await tx.product.findUnique({
              where: { id: productId },
              include: { inventory: true },
            });
            if (!product || !product.isActive) {
              throw new Error("One of the purchase products in your cart is unavailable.");
            }
            if (!product.buyEnabled) {
              throw new Error(`Purchasing is not enabled for ${product.sku}.`);
            }
            if (!product.inventory || quantity > product.inventory.availableQuantity) {
              throw new Error(
                `Insufficient stock for ${product.sku}. Available: ${product.inventory?.availableQuantity ?? 0}, requested: ${quantity}.`
              );
            }
            const unitPrice = product.buyPrice ? Number(product.buyPrice) : null;
            bookingItemsData.push({
              productId: product.id,
              quantity,
              unitPrice,
              lineTotal: unitPrice !== null ? unitPrice * quantity : null,
            });
          }

          const requestCode = generateRequestCode("BUY");
          const buyBooking = await tx.bookingRequest.create({
            data: {
              requestCode,
              userId: session.userId,
              bookingType: "BUY",
              status: "PENDING_ADMIN_VERIFICATION",
              paymentStatus: "NOT_INITIATED",
              customerName: data.customerName,
              customerEmail: data.customerEmail,
              customerPhone: data.customerPhone,
              deliveryAddress: data.deliveryAddress,
              city: data.city,
              state: data.state,
              postalCode: data.postalCode,
              notes: data.notes || null,
              idempotencyKey: buyIdemp,
              items: { create: bookingItemsData },
              statusHistory: {
                create: {
                  toStatus: "PENDING_ADMIN_VERIFICATION",
                  changedById: session.userId,
                  note: `Purchase cart submitted (${bookingItemsData.length} product line(s))`,
                },
              },
            },
          });

          await createNotification(
            {
              userId: session.userId,
              bookingRequestId: buyBooking.id,
              audience: "CUSTOMER",
              type: "BOOKING_SUBMITTED",
              title: "Purchase Cart Request Submitted",
              message: `Request ${buyBooking.requestCode} (${bookingItemsData.length} item(s)) is pending administrator verification.`,
            },
            tx
          );

          await notifyAllAdmins(
            {
              bookingRequestId: buyBooking.id,
              type: "NEW_BOOKING_REQUEST",
              title: "New Cart Purchase Request",
              message: `${data.customerName} submitted ${buyBooking.requestCode} with ${bookingItemsData.length} item(s).`,
            },
            tx
          );

          await writeAuditLog(
            {
              actorId: session.userId,
              action: "CART_BUY_CHECKOUT",
              entityType: "BOOKING_REQUEST",
              entityId: buyBooking.id,
              metadata: { requestCode: buyBooking.requestCode, lineCount: bookingItemsData.length },
              ipAddress: ip,
            },
            tx
          );

          results.push({ id: buyBooking.id, requestCode: buyBooking.requestCode, bookingType: "BUY" });
        }
      }

      // 2. Create one RENT BookingRequest per rental line item (distinct dates & locations)
      for (let idx = 0; idx < data.rentItems.length; idx++) {
        const ri = data.rentItems[idx];
        const rentIdemp = data.idempotencyKey ? `${data.idempotencyKey}:RENT:${idx}` : null;
        if (rentIdemp) {
          const dup = await tx.bookingRequest.findUnique({ where: { idempotencyKey: rentIdemp } });
          if (dup && dup.userId === session.userId) {
            results.push({ id: dup.id, requestCode: dup.requestCode, bookingType: "RENT" });
            continue;
          }
        }

        const product = await tx.product.findUnique({
          where: { id: ri.productId },
          include: { inventory: true },
        });
        if (!product || !product.isActive) {
          throw new Error("One of the rental products in your cart is unavailable.");
        }
        if (!product.rentEnabled) {
          throw new Error(`Rental is not enabled for ${product.sku}.`);
        }
        if (ri.quantity < product.minRentalQty || ri.quantity > product.maxRentalQty) {
          throw new Error(
            `Rental quantity for ${product.sku} must be between ${product.minRentalQty} and ${product.maxRentalQty}.`
          );
        }

        const startDate = new Date(ri.startDate);
        const endDate = new Date(ri.endDate);
        const durationDays = Math.max(1, differenceInCalendarDays(endDate, startDate) + 1);

        const avail = await calculateRentalAvailability(tx, product.id, startDate, endDate);
        if (avail.availableForWindow < ri.quantity) {
          throw new Error(
            `Insufficient rental availability for ${product.sku} (${avail.availableForWindow} available for selected dates incl. ${avail.bufferDays}d buffer).`
          );
        }

        const unitPrice = BASE_AMOUNT_INR;
        const multiplier =
          product.rentalBasis === "MONTHLY"
            ? Math.max(1, Math.ceil(durationDays / 30))
            : product.rentalBasis === "WEEKLY"
            ? Math.max(1, Math.ceil(durationDays / 7))
            : durationDays;
        const lineTotal = unitPrice !== null ? unitPrice * ri.quantity * multiplier : null;

        const requestCode = generateRequestCode("RENT");
        const rentBooking = await tx.bookingRequest.create({
          data: {
            requestCode,
            userId: session.userId,
            bookingType: "RENT",
            status: "PENDING_ADMIN_VERIFICATION",
            paymentStatus: "NOT_INITIATED",
            customerName: data.customerName,
            customerEmail: data.customerEmail,
            customerPhone: data.customerPhone,
            deliveryAddress: data.deliveryAddress,
            city: data.city,
            state: data.state,
            postalCode: data.postalCode,
            eventLocation: ri.eventLocation,
            notes: data.notes || null,
            idempotencyKey: rentIdemp,
            items: {
              create: {
                productId: product.id,
                quantity: ri.quantity,
                unitPrice,
                securityDeposit: product.securityDeposit
                  ? Number(product.securityDeposit) * ri.quantity
                  : null,
                lineTotal,
              },
            },
            rentalDetail: {
              create: {
                startDate,
                endDate,
                durationDays,
                bufferDays: product.prepBufferDays,
                eventLocation: ri.eventLocation,
                rentalStatus: "PENDING",
              },
            },
            statusHistory: {
              create: {
                toStatus: "PENDING_ADMIN_VERIFICATION",
                changedById: session.userId,
                note: "Rental request submitted from customer cart",
              },
            },
          },
        });

        await createNotification(
          {
            userId: session.userId,
            bookingRequestId: rentBooking.id,
            audience: "CUSTOMER",
            type: "BOOKING_SUBMITTED",
            title: "Rental Cart Request Submitted",
            message: `Request ${rentBooking.requestCode} for ${product.sku} is pending administrator verification.`,
          },
          tx
        );

        await notifyAllAdmins(
          {
            bookingRequestId: rentBooking.id,
            type: "NEW_BOOKING_REQUEST",
            title: "New Cart Rental Request",
            message: `${data.customerName} submitted rental ${rentBooking.requestCode} (Qty: ${ri.quantity}).`,
          },
          tx
        );

        await writeAuditLog(
          {
            actorId: session.userId,
            action: "CART_RENT_CHECKOUT",
            entityType: "BOOKING_REQUEST",
            entityId: rentBooking.id,
            metadata: { requestCode: rentBooking.requestCode, sku: product.sku, quantity: ri.quantity },
            ipAddress: ip,
          },
          tx
        );

        results.push({ id: rentBooking.id, requestCode: rentBooking.requestCode, bookingType: "RENT" });
      }

      // Clear persistent server cart atomically upon checkout success
      await tx.cartItemRecord.deleteMany({
        where: {
          OR: [
            ...(cartToken ? [{ cartToken }] : []),
            { userId: session.userId },
          ],
        },
      });

      return results;
    });

    const requestCodes = createdBookings.map((b) => b.requestCode);
    if (isFormSubmit) {
      return relativeRedirect(
        `/cart?submitted=${encodeURIComponent(requestCodes.join(","))}`,
        303
      );
    }

    return NextResponse.json(
      {
        bookings: createdBookings,
        requestCodes,
        message: CONFIRMATION_POPUP_MESSAGE,
      },
      { status: 201 }
    );
  } catch (error) {
    if (isFormSubmit) {
      const msg = error instanceof Error ? error.message : "Checkout failed. Please try again.";
      return relativeRedirect(`/cart?checkoutError=${encodeURIComponent(msg)}`, 303);
    }
    return handleApiError(error);
  }
}
