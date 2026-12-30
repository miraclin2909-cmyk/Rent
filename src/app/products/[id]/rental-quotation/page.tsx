import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ProductLiveBackground } from "@/components/ProductLiveBackground";
import { RentalQuotationClient } from "@/components/RentalQuotationClient";
import { getSetting, DEFAULT_PAYMENT_SETTINGS, type PaymentSettings } from "@/lib/settings";
import { getProductDimensionConfig } from "@/lib/product-dimensions-server";
import type { AuthUser } from "@/components/AuthProvider";

export const dynamic = "force-dynamic";

export default async function RentalQuotationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [session, product, paymentSettings] = await Promise.all([
    getSession().catch(() => null),
    prisma.product.findFirst({
      where: { isActive: true, OR: [{ id }, { slug: id }] },
      include: {
        category: { select: { name: true } },
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
      },
    }),
    getSetting<PaymentSettings>("payment", DEFAULT_PAYMENT_SETTINGS),
  ]);

  if (!product) {
    notFound();
  }

  const dimensionConfig = await getProductDimensionConfig(product.id);

  let user: AuthUser | null = null;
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
      user = {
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
    <div className="min-h-screen flex flex-col relative">
      <ProductLiveBackground />
      <Navbar />
      <main className="relative flex-1 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-10">
        <RentalQuotationClient
          product={{
            id: product.id,
            slug: product.slug,
            sku: product.sku,
            name: product.name,
            shortDescription: product.shortDescription,
            categoryName: product.category.name,
            imageUrl: product.images[0]?.url || "/images/product-1.jpg",
            rentEnabled: product.rentEnabled,
            minRentalQty: product.minRentalQty,
            maxRentalQty: product.maxRentalQty,
            prepBufferDays: product.prepBufferDays,
            dimensionConfig,
          }}
          user={user}
          taxRatePercent={paymentSettings.defaultTaxRatePercent}
        />
      </main>
      <Footer />
    </div>
  );
}
