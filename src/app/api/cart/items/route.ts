import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import {
  CART_COOKIE_NAME,
  getCartCookieOptions,
  getOrCreateCartToken,
  loadServerCart,
  parseFlexibleBody,
  safeInternalRedirect,
} from "@/lib/cart-server";
import { handleApiError } from "@/lib/api-utils";
import { buildCartItemKey } from "@/lib/cart-dimensions";
import { addDaysToDateString, getTodayDateString } from "@/lib/rental-dates";
import type { MeasurementUnit } from "@/lib/measurements";

export async function POST(request: Request) {
  try {
    const { data, isForm } = await parseFlexibleBody(request);
    const session = await getSession().catch(() => null);
    const { token } = getOrCreateCartToken(request);

    const mode = data.mode?.toUpperCase() === "RENT" ? "RENT" : "BUY";
    const productId = data.productId?.trim() || "";
    const requestedQty = Math.max(1, Math.floor(Number(data.quantity) || 1));
    const returnTo = safeInternalRedirect(data.returnTo, "/cart");
    const customWidth = Number(data.customWidth ?? data.width);
    const customHeight = Number(data.customHeight ?? data.height);
    const measurementUnit: MeasurementUnit =
      (data.measurementUnit ?? data.unit) === "mm" ? "mm" : "ft";
    const hasDims =
      Number.isFinite(customWidth) &&
      Number.isFinite(customHeight) &&
      customWidth > 0 &&
      customHeight > 0;

    const buildRedirect = (error?: string) => {
      const target = error
        ? `${returnTo}${returnTo.includes("?") ? "&" : "?"}cartError=${encodeURIComponent(error)}`
        : returnTo;
      const res = new NextResponse(null, { status: 303, headers: { Location: target } });
      res.cookies.set(CART_COOKIE_NAME, token, getCartCookieOptions(request));
      return res;
    };

    const product = await prisma.product.findFirst({
      where: { id: productId, isActive: true },
      include: { inventory: { select: { availableQuantity: true } } },
    });

    if (!product) {
      if (isForm) return buildRedirect("Product not found or inactive.");
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    if (mode === "BUY" && !product.buyEnabled) {
      if (isForm) return buildRedirect("Purchase is not enabled for this product.");
      return NextResponse.json({ error: "Purchase is not enabled." }, { status: 400 });
    }
    if (mode === "RENT" && !product.rentEnabled) {
      if (isForm) return buildRedirect("Rental is not enabled for this product.");
      return NextResponse.json({ error: "Rental is not enabled." }, { status: 400 });
    }

    let startDate: string | null = null;
    let endDate: string | null = null;
    let eventLocation: string | null = null;
    let itemKey = buildCartItemKey({
      mode: "BUY",
      productId: product.id,
      ...(hasDims ? { width: customWidth, height: customHeight, unit: measurementUnit } : {}),
    });
    let maxAllowed: number | undefined;

    if (mode === "BUY") {
      const available = product.inventory?.availableQuantity ?? 0;
      if (available <= 0) {
        if (isForm) return buildRedirect("This product is currently out of stock.");
        return NextResponse.json({ error: "Out of stock." }, { status: 400 });
      }
      maxAllowed = available;
    } else {
      const today = getTodayDateString("Asia/Kolkata");
      const tomorrow = addDaysToDateString(today, 1);
      startDate = data.startDate?.trim() || tomorrow;
      endDate = data.endDate?.trim() || tomorrow;
      if (startDate < today || endDate < startDate) {
        if (isForm) return buildRedirect("Select valid future rental start and end dates.");
        return NextResponse.json(
          { error: "Select valid future rental start and end dates." },
          { status: 400 }
        );
      }
      eventLocation = data.eventLocation?.trim() || "<SITE_LOCATION>";
      itemKey = buildCartItemKey({
        mode: "RENT",
        productId: product.id,
        startDate,
        endDate,
        ...(hasDims ? { width: customWidth, height: customHeight, unit: measurementUnit } : {}),
      });
      maxAllowed = Math.max(1, product.maxRentalQty);
    }

    const existing = await prisma.cartItemRecord.findUnique({
      where: { cartToken_itemKey: { cartToken: token, itemKey } },
    });

    let finalQty = requestedQty;
    let clamped = false;
    let added = true;

    if (existing) {
      const nextQty = existing.quantity + requestedQty;
      if (maxAllowed !== undefined && nextQty > maxAllowed) {
        finalQty = maxAllowed;
        clamped = true;
        added = finalQty > existing.quantity;
      } else {
        finalQty = nextQty;
      }
      await prisma.cartItemRecord.update({
        where: { id: existing.id },
        data: {
          quantity: finalQty,
          userId: session?.userId ?? existing.userId,
          ...(eventLocation ? { eventLocation } : {}),
        },
      });
    } else {
      if (mode === "RENT") {
        finalQty = Math.max(product.minRentalQty, requestedQty);
      }
      if (maxAllowed !== undefined && finalQty > maxAllowed) {
        finalQty = maxAllowed;
        clamped = true;
      }
      await prisma.cartItemRecord.create({
        data: {
          cartToken: token,
          userId: session?.userId ?? null,
          itemKey,
          mode,
          productId: product.id,
          quantity: finalQty,
          startDate,
          endDate,
          eventLocation,
        },
      });
    }

    if (isForm) {
      return buildRedirect();
    }

    const items = await loadServerCart(token, session?.userId ?? null);
    const res = NextResponse.json({
      items,
      result: { added, clamped, quantity: finalQty, maxAllowed },
    });
    res.cookies.set(CART_COOKIE_NAME, token, getCartCookieOptions(request));
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
