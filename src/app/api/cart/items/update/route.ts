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

export async function POST(request: Request) {
  try {
    const { data, isForm } = await parseFlexibleBody(request);
    const session = await getSession().catch(() => null);
    const { token } = getOrCreateCartToken(request);
    const itemKey = data.key?.trim() || "";
    const returnTo = safeInternalRedirect(data.returnTo, "/cart");

    const whereOr = [
      { cartToken: token, itemKey },
      ...(session?.userId ? [{ userId: session.userId, itemKey }] : []),
    ];

    const existing = await prisma.cartItemRecord.findFirst({
      where: { OR: whereOr },
      include: { product: { include: { inventory: true } } },
    });

    if (existing) {
      const nextData: {
        quantity?: number;
        startDate?: string;
        endDate?: string;
        eventLocation?: string;
      } = {};

      if (data.quantity !== undefined && data.quantity !== "") {
        let q = Math.max(1, Math.floor(Number(data.quantity) || existing.quantity));
        if (existing.mode === "BUY") {
          const maxStock = existing.product.inventory?.availableQuantity ?? 0;
          if (maxStock > 0) q = Math.min(q, maxStock);
        } else {
          q = Math.max(existing.product.minRentalQty, Math.min(existing.product.maxRentalQty, q));
        }
        nextData.quantity = q;
      }
      if (data.startDate) nextData.startDate = data.startDate.trim();
      if (data.endDate) nextData.endDate = data.endDate.trim();
      if (data.eventLocation !== undefined) {
        nextData.eventLocation = data.eventLocation.trim();
      }

      await prisma.cartItemRecord.update({
        where: { id: existing.id },
        data: nextData,
      });
    }

    if (isForm) {
      const res = new NextResponse(null, { status: 303, headers: { Location: returnTo } });
      res.cookies.set(CART_COOKIE_NAME, token, getCartCookieOptions(request));
      return res;
    }

    const items = await loadServerCart(token, session?.userId ?? null);
    const res = NextResponse.json({ items });
    res.cookies.set(CART_COOKIE_NAME, token, getCartCookieOptions(request));
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
