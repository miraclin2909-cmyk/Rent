import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { getSession, getSessionCookieOptions } from "@/lib/auth";
import { BASE_AMOUNT_INR } from "@/lib/measurements";
import { parseCartItemDimensions } from "@/lib/cart-dimensions";
import type { CartItem } from "@/components/CartProvider";

export const CART_COOKIE_NAME = "ipixel_cart";

export async function readCartTokenFromCookies(): Promise<string | null> {
  const store = await cookies();
  return store.get(CART_COOKIE_NAME)?.value ?? null;
}

export function getCartTokenFromRequest(request: Request): string | null {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === CART_COOKIE_NAME && v.length > 0) {
      return decodeURIComponent(v.join("="));
    }
  }
  return null;
}

export function getOrCreateCartToken(request: Request): { token: string; isNew: boolean } {
  const existing = getCartTokenFromRequest(request);
  if (existing && existing.length >= 8 && existing.length <= 100) {
    return { token: existing, isNew: false };
  }
  return { token: randomUUID(), isNew: true };
}

export function getCartCookieOptions(request: Request) {
  return {
    ...getSessionCookieOptions(request),
    maxAge: 60 * 60 * 24 * 30, // 30 days
  };
}

export async function loadServerCart(
  cartToken?: string | null,
  userId?: string | null
): Promise<CartItem[]> {
  if (!cartToken && !userId) return [];

  const orClause = [
    ...(cartToken ? [{ cartToken }] : []),
    ...(userId ? [{ userId }] : []),
  ];

  const rows = await prisma.cartItemRecord.findMany({
    where: { OR: orClause },
    orderBy: { createdAt: "asc" },
    include: {
      product: {
        include: {
          images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
          inventory: { select: { availableQuantity: true } },
        },
      },
    },
  });

  // Deduplicate by itemKey if both guest cartToken and userId matched
  const seen = new Set<string>();
  const items: CartItem[] = [];
  for (const row of rows) {
    if (!row.product || !row.product.isActive) continue;
    if (seen.has(row.itemKey)) continue;
    seen.add(row.itemKey);

    const dims = parseCartItemDimensions(row.itemKey);

    items.push({
      key: row.itemKey,
      mode: row.mode,
      productId: row.productId,
      sku: row.product.sku,
      name: row.product.name,
      slug: row.product.slug,
      imageUrl: row.product.images[0]?.url || "/images/product-1.jpg",
      quantity: row.quantity,
      maxStock: row.product.inventory?.availableQuantity ?? 0,
      minRentalQty: row.product.minRentalQty,
      maxRentalQty: row.product.maxRentalQty,
      unitPrice:
        row.mode === "BUY"
          ? row.product.buyPrice !== null
            ? Number(row.product.buyPrice)
            : null
          : BASE_AMOUNT_INR,
      rentalBasis: row.product.rentalBasis,
      securityDeposit:
        row.product.securityDeposit !== null ? Number(row.product.securityDeposit) : null,
      prepBufferDays: row.product.prepBufferDays,
      startDate: row.startDate ?? undefined,
      endDate: row.endDate ?? undefined,
      eventLocation: row.eventLocation ?? undefined,
      ...(dims
        ? {
            customWidth: dims.customWidth,
            customHeight: dims.customHeight,
            measurementUnit: dims.measurementUnit,
            standardUnitsCount: dims.standardUnitsCount,
          }
        : {}),
    });
  }

  return items;
}

export async function loadCurrentSessionCart(): Promise<CartItem[]> {
  const [token, session] = await Promise.all([
    readCartTokenFromCookies(),
    getSession().catch(() => null),
  ]);
  return loadServerCart(token, session?.userId ?? null);
}

export async function parseFlexibleBody(request: Request): Promise<{
  data: Record<string, string>;
  isForm: boolean;
}> {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    const json = await request.json();
    const out: Record<string, string> = {};
    if (json && typeof json === "object") {
      for (const [k, v] of Object.entries(json)) {
        if (v !== undefined && v !== null) out[k] = String(v);
      }
    }
    return { data: out, isForm: false };
  }
  const fd = await request.formData();
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) {
    out[k] = typeof v === "string" ? v : "";
  }
  return { data: out, isForm: true };
}

export function safeInternalRedirect(target?: string | null, fallback = "/cart"): string {
  if (!target || typeof target !== "string") return fallback;
  if (target.startsWith("/") && !target.startsWith("//")) return target;
  return fallback;
}
