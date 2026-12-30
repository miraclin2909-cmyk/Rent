import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getSession, isAdminRole } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ProductDetailClient } from "@/components/ProductDetailClient";
import { ProductLiveBackground } from "@/components/ProductLiveBackground";
import { getSetting, DEFAULT_PAYMENT_SETTINGS, type PaymentSettings } from "@/lib/settings";
import { getProductDimensionConfig } from "@/lib/product-dimensions-server";
import type { AuthUser } from "@/components/AuthProvider";

export const dynamic = "force-dynamic";

export default async function ProductDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const initialAction = typeof sp.action === "string" ? sp.action : undefined;
  const initialSubmittedCode = typeof sp.submitted === "string" ? sp.submitted : undefined;
  const initialBookingError = typeof sp.bookingError === "string" ? sp.bookingError : undefined;
  const isPreviewParam = sp.preview === "1" || sp.preview === "true";

  const [session, adminSession] = await Promise.all([
    getSession().catch(() => null),
    isPreviewParam ? getAdminSession().catch(() => null) : Promise.resolve(null),
  ]);
  const canPreviewInactive = Boolean(
    isPreviewParam &&
      ((adminSession && isAdminRole(adminSession.role)) ||
        (session && isAdminRole(session.role)))
  );

  const product = await prisma.product.findFirst({
    where: {
      ...(canPreviewInactive ? {} : { isActive: true }),
      OR: [{ id }, { slug: id }],
    },
    include: {
      category: { select: { id: true, name: true, slug: true } },
      images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
      features: { orderBy: { sortOrder: "asc" } },
      inventory: {
        select: {
          totalQuantity: true,
          availableQuantity: true,
          reservedQuantity: true,
          rentedQuantity: true,
        },
      },
    },
  });

  if (!product) {
    notFound();
  }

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

  const [paymentSettings, dimensionConfig] = await Promise.all([
    getSetting<PaymentSettings>("payment", DEFAULT_PAYMENT_SETTINGS),
    getProductDimensionConfig(product.id),
  ]);

  return (
    <div className="min-h-screen flex flex-col relative">
      <ProductLiveBackground />
      <Navbar />
      <main className="relative flex-1 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-10 animate-page-enter">
        {!product.isActive && (
          <div className="mb-6 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            <strong>Admin Preview:</strong> This product is currently inactive and hidden from the
            public catalogue.
          </div>
        )}
        <ProductDetailClient
          initialAction={initialAction}
          initialUser={initialUser}
          initialSubmittedCode={initialSubmittedCode}
          initialBookingError={initialBookingError}
          taxRatePercent={paymentSettings.defaultTaxRatePercent}
          product={{
            ...product,
            buyPrice: product.buyPrice ? Number(product.buyPrice) : null,
            rentPrice: product.rentPrice ? Number(product.rentPrice) : null,
            securityDeposit: product.securityDeposit
              ? Number(product.securityDeposit)
              : null,
            technicalSpecs: Array.isArray(product.technicalSpecs)
              ? (product.technicalSpecs as Array<{ label: string; value: string }>)
              : [],
            dimensionConfig,
          }}
        />
      </main>
      <Footer />
    </div>
  );
}
