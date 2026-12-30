import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import {
  getCartCookieOptions,
  getOrCreateCartToken,
  loadServerCart,
} from "@/lib/cart-server";
import { handleApiError } from "@/lib/api-utils";

export async function GET(request: Request) {
  try {
    const session = await getSession().catch(() => null);
    const { token, isNew } = getOrCreateCartToken(request);
    const items = await loadServerCart(token, session?.userId ?? null);

    const res = NextResponse.json({ items });
    if (isNew) {
      res.cookies.set("ipixel_cart", token, getCartCookieOptions(request));
    }
    return res;
  } catch (error) {
    return handleApiError(error);
  }
}
