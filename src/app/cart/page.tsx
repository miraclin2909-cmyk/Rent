import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { loadCurrentSessionCart } from "@/lib/cart-server";
import { getSetting, DEFAULT_PAYMENT_SETTINGS, type PaymentSettings } from "@/lib/settings";
import { CartPageClient } from "@/components/CartPageClient";
import type { AuthUser } from "@/components/AuthProvider";

export const dynamic = "force-dynamic";

export default async function CartPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const cartError = typeof sp.cartError === "string" ? sp.cartError : undefined;
  const checkoutError = typeof sp.checkoutError === "string" ? sp.checkoutError : undefined;
  const submitted = typeof sp.submitted === "string" ? sp.submitted : undefined;

  const [initialItems, session, paymentSettings] = await Promise.all([
    loadCurrentSessionCart().catch(() => []),
    getSession().catch(() => null),
    getSetting<PaymentSettings>("payment", DEFAULT_PAYMENT_SETTINGS),
  ]);

  let initialUser: AuthUser | null = null;
  if (session) {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        companyName: true,
        isActive: true,
        role: { select: { name: true } },
      },
    });
    if (dbUser && dbUser.isActive) {
      initialUser = {
        id: dbUser.id,
        email: dbUser.email,
        fullName: dbUser.fullName,
        phone: dbUser.phone,
        companyName: dbUser.companyName,
        role: dbUser.role.name,
      };
    }
  }

  return (
    <CartPageClient
      initialItems={initialItems}
      initialUser={initialUser}
      cartError={cartError || checkoutError}
      taxRatePercent={paymentSettings.defaultTaxRatePercent}
      initialSubmittedCodes={
        submitted ? submitted.split(",").map((s) => s.trim()).filter(Boolean) : undefined
      }
    />
  );
}
