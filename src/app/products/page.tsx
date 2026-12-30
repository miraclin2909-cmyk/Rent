import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { ProductCatalogClient } from "@/components/ProductCatalogClient";
import { ProductLiveBackground } from "@/components/ProductLiveBackground";
import { CustomSizeCalculator } from "@/components/CustomSizeCalculator";
import { queryCatalogProducts } from "@/lib/product-query";
import { DEFAULT_PAYMENT_SETTINGS, getSetting, type PaymentSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const initialPage = Math.max(1, Number(pick("page") || 1) || 1);
  const featuredRaw = pick("featured").trim().toLowerCase();
  const initialFilters = {
    q: pick("q"),
    category: "",
    mode: pick("mode").toUpperCase(),
    availability: pick("availability").toLowerCase(),
    featured:
      featuredRaw === "true" || featuredRaw === "on" || featuredRaw === "1"
        ? "true"
        : "",
    minPrice: pick("minPrice"),
    maxPrice: pick("maxPrice"),
    sort: pick("sort").toLowerCase() || "newest",
    page: initialPage,
  };

  const [initialResult, paymentSettings] = await Promise.all([
    queryCatalogProducts({
      ...initialFilters,
      limit: 12,
    }),
    getSetting<PaymentSettings>("payment", DEFAULT_PAYMENT_SETTINGS),
  ]);

  const defaultSlug = initialResult.products[0]?.slug || "product-placeholder-001";

  return (
    <div className="min-h-screen flex flex-col relative">
      <ProductLiveBackground />
      <Navbar />

      {/* Grand Live-Animated Product Catalogue Hero Banner */}
      <section className="relative ipixel-hero-bg text-white overflow-hidden border-b border-[#a0cb3a]/25">
        <div className="absolute inset-0 ipixel-hero-grid" />
        <div className="absolute -top-24 -left-16 w-[420px] h-[420px] rounded-full bg-[#10b981]/25 blur-[100px] pointer-events-none animate-aurora-a" />
        <div className="absolute -bottom-24 right-[8%] w-[380px] h-[380px] rounded-full bg-[#a0cb3a]/24 blur-[100px] pointer-events-none animate-aurora-b" />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 w-[260px] bg-gradient-to-r from-transparent via-white/[0.06] to-transparent pointer-events-none animate-hero-beam"
        />
        <div className="relative mx-auto max-w-[1380px] px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 animate-fade-up">
              <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-gradient-to-r from-[#a0cb3a] to-[#56d692] text-[#062419] text-[11px] font-bold uppercase tracking-[0.14em] mb-4 shadow-md shadow-[#a0cb3a]/20">
                <span className="w-1.5 h-1.5 rounded-full bg-[#062419] animate-live-dot" />
                Sales &amp; Rental Inventory
              </p>
              <h1 className="text-[34px] sm:text-[46px] font-semibold leading-tight text-white">
                Product{" "}
                <span className="bg-gradient-to-r from-[#a0cb3a] to-[#5de29f] bg-clip-text text-transparent">
                  Catalogue
                </span>
              </h1>
              <p className="text-[15px] sm:text-[16px] text-[#d6eee0] mt-2.5 max-w-2xl">
                Browse available LED displays for purchase or date-scheduled rental, or customise
                your own dimensions below for instant pricing.
              </p>
            </div>

            <div
              className="lg:col-span-5 flex flex-col items-start lg:items-end gap-5 animate-fade-up"
              style={{ animationDelay: "120ms" }}
            >
              <span className="text-[48px] sm:text-[64px] font-extrabold tracking-tight leading-none text-white select-none">
                Rent
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <div className="px-4 py-2.5 rounded-lg bg-[#062419]/75 backdrop-blur-md border border-[#a0cb3a]/35 min-w-[112px]">
                  <p className="text-[10.5px] uppercase tracking-wider text-[#9bd6b5]">Products</p>
                  <p className="text-[20px] font-bold text-white leading-tight">
                    {initialResult.pagination.total}
                  </p>
                </div>
                <a
                  href="#custom-size"
                  className="px-5 py-3 rounded-lg bg-gradient-to-r from-[#a0cb3a] to-[#56d692] text-[#062419] text-[13px] font-bold uppercase tracking-wider hover:brightness-105 transition-all no-underline shadow-md"
                >
                  Customise Size ↓
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="relative flex-1 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-10 space-y-10 animate-page-enter">
        <CustomSizeCalculator
          targetProductSlug={defaultSlug}
          taxRatePercent={paymentSettings.defaultTaxRatePercent}
        />
        <ProductCatalogClient
          categories={[]}
          initialFilters={initialFilters}
          initialProducts={initialResult.products}
          initialTotal={initialResult.pagination.total}
          initialTotalPages={initialResult.pagination.totalPages}
        />
      </main>
      <Footer />
    </div>
  );
}
