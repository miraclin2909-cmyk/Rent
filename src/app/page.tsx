import Link from "next/link";
import { ArrowRight, ArrowUpRight, Headphones, Layers, ShieldCheck, Wrench } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ProductCard, type CatalogProduct } from "@/components/ProductCard";
import { HeroProductSpotlight } from "@/components/HeroProductSpotlight";
import { ScrollReveal } from "@/components/ScrollReveal";
import { DEFAULT_PRODUCT_DIMENSIONS } from "@/lib/product-dimensions";
import { getAllProductDimensionConfigs } from "@/lib/product-dimensions-server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [productsRaw, dimensionConfigs] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true },
      orderBy: [{ isFeatured: "desc" }, { createdAt: "desc" }],
      take: 8,
      include: {
        category: { select: { id: true, name: true, slug: true } },
        images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }] },
        features: { orderBy: { sortOrder: "asc" } },
        inventory: { select: { availableQuantity: true, totalQuantity: true } },
      },
    }),
    getAllProductDimensionConfigs(),
  ]);

  const showcaseProducts: CatalogProduct[] = productsRaw.map((p) => ({
    ...p,
    buyPrice: p.buyPrice ? Number(p.buyPrice) : null,
    rentPrice: p.rentPrice ? Number(p.rentPrice) : null,
    securityDeposit: p.securityDeposit ? Number(p.securityDeposit) : null,
    dimensionConfig: dimensionConfigs[p.id] ?? DEFAULT_PRODUCT_DIMENSIONS,
  }));

  const featuredGridProducts = showcaseProducts.filter((p) => p.isFeatured).slice(0, 6);
  if (featuredGridProducts.length < 6) {
    for (const p of showcaseProducts) {
      if (featuredGridProducts.length >= 6) break;
      if (!featuredGridProducts.some((x) => x.id === p.id)) featuredGridProducts.push(p);
    }
  }

  const pillars = [
    {
      icon: ShieldCheck,
      title: "Verified Fulfilment Workflow",
      desc: "Every purchase and rental request passes structured administrator availability verification and payment confirmation before dispatch.",
    },
    {
      icon: Layers,
      title: "Quality-Controlled Inventory",
      desc: "Real-time fleet ledger tracks total, available, reserved, rented, sold, and inspection-pending units across the entire catalogue.",
    },
    {
      icon: Wrench,
      title: "Flexible Rental Options",
      desc: "Daily, weekly, and monthly scheduling with automatic preparation and return buffer protection to eliminate double bookings.",
    },
    {
      icon: Headphones,
      title: "Dedicated Customer Support",
      desc: "In-app notifications, transparent status tracking, and direct communication across approval, payment, dispatch, and return stages.",
    },
  ];

  const tickerItems = [
    "Admin-Verified Quotations",
    "Date-Protected Rental Scheduling",
    "Customized Size Pricing",
    "Live Fleet Availability",
    "Instant PDF Quotations & Invoices",
    "9-Stage Order Tracking",
    "Razorpay & Manual Transfer Ready",
    "Role-Isolated Admin Console",
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* HERO SLIDESHOW */}
        <section className="relative w-full overflow-hidden bg-[#041810]">
          <HeroProductSpotlight />
        </section>

        {/* SLEEK INFINITE CAPABILITY MARQUEE */}
        <div className="border-b border-[#0e7a4d]/15 bg-white/70 backdrop-blur-md overflow-hidden py-3">
          <div className="animate-marquee gap-10">
            {[...tickerItems, ...tickerItems].map((item, idx) => (
              <span
                key={`${item}-${idx}`}
                className="inline-flex items-center gap-3 text-[12px] font-semibold uppercase tracking-[0.12em] text-[#0b462e] whitespace-nowrap"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-gradient-to-r from-[#0e7a4d] to-[#a0cb3a]" />
                {item}
              </span>
            ))}
          </div>
        </div>

        {/* FEATURED PRODUCTS */}
        <section className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 pt-16">
          <ScrollReveal>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-[12px] uppercase tracking-[0.14em] text-[#0e7a4d] font-semibold mb-2">
                  Available for Purchase &amp; Rental
                </p>
                <h2 className="text-[30px] sm:text-[36px] font-semibold text-[#07291d]">
                  Featured Products
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/products#custom-size" className="btn-primary !py-2 !px-5">
                  Customise Size
                  <ArrowUpRight className="w-4 h-4" />
                </Link>
                <Link href="/products" className="btn-secondary !py-2 !px-5">
                  Browse Full Catalogue
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </ScrollReveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredGridProducts.map((product, i) => (
              <ScrollReveal key={product.id} delayMs={i * 65} className="h-full">
                <ProductCard product={product} />
              </ScrollReveal>
            ))}
          </div>
        </section>

        {/* WHY CHOOSE US / ABOUT */}
        <section id="about" className="mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 pt-20">
          <ScrollReveal>
            <div className="corner-card rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12 group">
              <div className="lg:col-span-5 relative min-h-[280px] bg-[#07291d] overflow-hidden">
                <img
                  src="/images/engineering-lab.jpg"
                  alt="Engineering laboratory placeholder"
                  className="w-full h-full object-cover transition-transform duration-1000 ease-out group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#062419]/65 via-transparent to-transparent" />
              </div>
              <div className="lg:col-span-7 p-8 sm:p-12 bg-white/95">
                <p className="text-[12px] uppercase tracking-[0.14em] text-[#0e7a4d] font-semibold mb-2">
                  Why Choose Us
                </p>
                <h2 className="text-[28px] sm:text-[34px] font-semibold text-[#07291d] mb-4">
                  Structured for Reliability &amp; Operational Clarity
                </h2>
                <p className="text-[15px] text-[#335446] leading-relaxed mb-8 max-w-2xl">
                  Built around an engineering-first operational workflow, this platform keeps sales,
                  date-based rentals, verification, payments, and fulfilment aligned in a single
                  source of truth.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  {pillars.map((item, idx) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.title}
                        className="flex items-start gap-3.5 p-3 rounded-lg hover:bg-[#edf7f1] transition-colors"
                        style={{ transitionDelay: `${idx * 40}ms` }}
                      >
                        <span className="w-10 h-10 rounded-lg bg-gradient-to-br from-[#a0cb3a]/30 to-[#10b981]/25 text-[#094930] border border-[#0e7a4d]/15 flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                          <Icon className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 className="text-[15px] font-semibold text-[#07291d]">{item.title}</h3>
                          <p className="text-[13px] text-[#335446] mt-1 leading-relaxed">
                            {item.desc}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>

      <Footer />
    </div>
  );
}
