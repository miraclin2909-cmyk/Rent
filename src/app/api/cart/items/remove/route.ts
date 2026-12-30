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

    await prisma.cartItemRecord.deleteMany({
      where: {
        OR: [
          { cartToken: token, itemKey },
          ...(session?.userId ? [{ userId: session.userId, itemKey }] : []),
        ],
      },
    });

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
