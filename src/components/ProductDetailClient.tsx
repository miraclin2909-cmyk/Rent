"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { differenceInCalendarDays } from "date-fns";
import {
  Calendar,
  Ruler,
  ShoppingBag,
  ShoppingCart,
  ZoomIn,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/format";
import { TERMS_AND_CONDITIONS_LINES, TERMS_AND_CONDITIONS_TITLE } from "@/lib/terms";
import { useAuth } from "@/components/AuthProvider";
import { useCart } from "@/components/CartProvider";
import { type FeatureItem } from "@/components/ProductFeaturesModal";
import { BookingFormModal } from "@/components/BookingFormModal";
import { BookingConfirmationModal } from "@/components/BookingConfirmationModal";
import { AddToCartRentModal } from "@/components/AddToCartRentModal";
import {
  DimensionSelectModal,
  type DimensionModalAction,
  type DimensionModalResult,
} from "@/components/DimensionSelectModal";
import { addDaysToDateString, calculateInclusiveRentalDays, getTodayDateString } from "@/lib/rental-dates";
import {
  BASE_AMOUNT_INR,
  DEFAULT_MEASUREMENTS,
  computeMeasurementPricing,
  parseMeasurementsFromParams,
  type CustomMeasurementsInput,
} from "@/lib/measurements";
import {
  DEFAULT_PRODUCT_DIMENSIONS,
  computeDailyRentalRateForSize,
  formatDimensionOptionLabel,
  type DimensionOption,
  type ProductDimensionConfig,
} from "@/lib/product-dimensions";

interface ProductDetailData {
  id: string;
  sku: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  technicalSpecs: Array<{ label: string; value: string }> | null;
  rentalConditions: string | null;
  termsConditions: string | null;
  buyPrice: number | null;
  rentPrice: number | null;
  rentalBasis: "DAILY" | "WEEKLY" | "MONTHLY";
  minRentalQty: number;
  maxRentalQty: number;
  securityDeposit: number | null;
  prepBufferDays: number;
  condition: string;
  buyEnabled: boolean;
  rentEnabled: boolean;
  category: { id: string; name: string; slug: string };
  images: Array<{ id: string; url: string; altText: string }>;
  features: FeatureItem[];
  inventory: {
    totalQuantity: number;
    availableQuantity: number;
    reservedQuantity: number;
    rentedQuantity: number;
  } | null;
  dimensionConfig?: ProductDimensionConfig;
}

export function ProductDetailClient({
  product,
  initialAction,
  initialUser = null,
  initialSubmittedCode,
  initialBookingError,
  taxRatePercent = 18,
}: {
  product: ProductDetailData;
  initialAction?: string;
  initialUser?: import("@/components/AuthProvider").AuthUser | null;
  initialSubmittedCode?: string;
  initialBookingError?: string;
  taxRatePercent?: number;
}) {
  const { user, loading: authLoading } = useAuth();
  const activeUser = user ?? initialUser;
  const { addBuyItem, addRentItem } = useCart();

  const dimConfig = product.dimensionConfig ?? DEFAULT_PRODUCT_DIMENSIONS;
  const dimPresets = dimConfig.options;
  const [selectedDimId, setSelectedDimId] = useState<string>(() =>
    dimPresets.length > 0 ? dimPresets[0].id : ""
  );
  const selectedPreset: DimensionOption | null = useMemo(
    () => dimPresets.find((p) => p.id === selectedDimId) ?? dimPresets[0] ?? null,
    [dimPresets, selectedDimId]
  );

  const images =
    product.images.length > 0
      ? product.images
      : [{ id: "default", url: "/images/product-1.jpg", altText: product.name }];

  const today = new Date().toISOString().split("T")[0];
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().split("T")[0];
  const plus3 = new Date(Date.now() + 4 * 86_400_000).toISOString().split("T")[0];

  const [activeImage, setActiveImage] = useState(images[0].url);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [rentCartOpen, setRentCartOpen] = useState(false);
  const [bookingMode, setBookingMode] = useState<"BUY" | "RENT" | null>(null);
  const [buyPanelOpen, setBuyPanelOpen] = useState(initialAction === "buy");
  const [buyQty, setBuyQty] = useState(1);
  const [confirmState, setConfirmState] = useState<{
    requestCode: string;
    message: string;
  } | null>(
    initialSubmittedCode
      ? {
          requestCode: initialSubmittedCode,
          message: "Your purchase will be verified and notify you soon.",
        }
      : null
  );

  // Custom rental measurements state (official 1.05 × 0.54 ft = ₹125 per standard unit, default input unit: ft)
  const [measurements, setMeasurements] = useState<CustomMeasurementsInput>({
    ...DEFAULT_MEASUREMENTS,
  });
  const [applyCustomToOrder, setApplyCustomToOrder] = useState(false);

  const measurementPricing = useMemo(
    () => computeMeasurementPricing(measurements),
    [measurements]
  );
  const isCustomSize = Boolean(applyCustomToOrder && measurementPricing);
  const adjustedBuyPrice = product.buyPrice;
  const adjustedRentPrice =
    isCustomSize && measurementPricing ? measurementPricing.unitPrice : BASE_AMOUNT_INR;
  const adjustedDeposit = product.securityDeposit;

  // Inline Rental Scheduler state
  const [schedStart, setSchedStart] = useState(tomorrow);
  const [schedEnd, setSchedEnd] = useState(plus3);
  const [schedQty, setSchedQty] = useState(product.minRentalQty || 1);
  const [schedLocation, setSchedLocation] = useState("");
  const [checkingSched, setCheckingSched] = useState(false);
  const [schedAvail, setSchedAvail] = useState<{
    available: boolean;
    availableForWindow: number;
    bufferDays: number;
  } | null>(null);

  const schedDays = useMemo(
    () => calculateInclusiveRentalDays(schedStart, schedEnd),
    [schedStart, schedEnd]
  );

  const schedEstimate = useMemo(() => {
    if (!adjustedRentPrice || schedDays <= 0) return null;
    const mult =
      product.rentalBasis === "MONTHLY"
        ? Math.max(1, Math.ceil(schedDays / 30))
        : product.rentalBasis === "WEEKLY"
        ? Math.max(1, Math.ceil(schedDays / 7))
        : schedDays;
    return adjustedRentPrice * schedQty * mult;
  }, [adjustedRentPrice, product.rentalBasis, schedDays, schedQty]);

  useEffect(() => {
    if (!product.rentEnabled || schedDays <= 0 || schedStart < today) {
      setSchedAvail(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCheckingSched(true);
      try {
        const res = await fetch(`/api/products/${product.id}/check-availability`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: controller.signal,
          body: JSON.stringify({
            startDate: schedStart,
            endDate: schedEnd,
            quantity: schedQty,
          }),
        });
        if (res.ok) {
          setSchedAvail(await res.json());
        } else {
          setSchedAvail(null);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setSchedAvail(null);
      } finally {
        if (!controller.signal.aborted) setCheckingSched(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [product.id, product.rentEnabled, schedStart, schedEnd, schedQty, schedDays, today]);

  // Auto-open buy/rent modal after login redirect (?action=buy|rent&start=...&end=...&qty=...)
  useEffect(() => {
    const sp = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const action = initialAction || sp?.get("action");
    const st = sp?.get("start");
    const en = sp?.get("end");
    const qt = sp?.get("qty");
    if (st) setSchedStart(st);
    if (en) setSchedEnd(en);
    if (qt && Number(qt) >= 1) setSchedQty(Number(qt));
    if (sp) {
      const m = parseMeasurementsFromParams({
        mWid: sp.get("mWid") ?? undefined,
        mHgt: sp.get("mHgt") ?? undefined,
        mLen: sp.get("mLen") ?? undefined,
        mUnit: sp.get("mUnit") ?? undefined,
      });
      if (m && product.rentEnabled) {
        setMeasurements(m);
        setApplyCustomToOrder(true);
      }
      if (qt && Number(qt) >= 1) {
        setBuyQty(Number(qt));
      }
    }
    if (!authLoading && activeUser && action === "rent" && product.rentEnabled) {
      setBookingMode("RENT");
    }
    if (action === "buy" && product.buyEnabled) {
      setBuyPanelOpen(true);
    }
  }, [authLoading, activeUser, initialAction, product.buyEnabled, product.rentEnabled]);

  const available = product.inventory?.availableQuantity ?? 0;

  function proceedWithDimensions(params: {
    action: "RENT" | "BUY" | "CART";
    width: number;
    height: number;
    unit: "ft" | "mm";
    cartMode?: "RENT" | "BUY";
    quantity?: number;
    startDate?: string;
    endDate?: string;
    preset?: boolean;
  }) {
    const qs = new URLSearchParams({
      w: String(params.width),
      h: String(params.height),
      unit: params.unit,
    });
    if (params.preset) qs.set("preset", "1");

    if (params.action === "RENT") {
      window.location.assign(`/products/${product.slug}/rental-quotation?${qs.toString()}`);
      return;
    }
    if (params.action === "BUY") {
      window.location.assign(`/products/${product.slug}/purchase-quotation?${qs.toString()}`);
      return;
    }

    const pricing = computeMeasurementPricing({
      width: params.width,
      height: params.height,
      unit: params.unit,
    });
    const stdUnits = pricing ? pricing.areaRatio : 1;
    const mode = params.cartMode ?? (product.rentEnabled ? "RENT" : "BUY");
    const qty = params.quantity ?? (product.minRentalQty || 1);

    if (mode === "RENT") {
      const istToday = getTodayDateString("Asia/Kolkata");
      const istTomorrow = addDaysToDateString(istToday, 1);
      const addRes = addRentItem({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        slug: product.slug,
        imageUrl: images[0].url,
        quantity: qty,
        minRentalQty: product.minRentalQty,
        maxRentalQty: product.maxRentalQty,
        unitPrice: BASE_AMOUNT_INR,
        rentalBasis: product.rentalBasis,
        securityDeposit: product.securityDeposit,
        prepBufferDays: product.prepBufferDays,
        startDate: params.startDate || istTomorrow,
        endDate: params.endDate || istTomorrow,
        eventLocation: schedLocation.trim() || "<SITE_LOCATION>",
        customWidth: params.width,
        customHeight: params.height,
        measurementUnit: params.unit,
        standardUnitsCount: stdUnits,
      });
      if (!addRes.added && addRes.clamped) {
        toast.info(`Maximum rental quantity (${addRes.maxAllowed}) is already in your cart.`);
      } else {
        toast.success(`Added rental (${params.width} × ${params.height} ${params.unit}) to cart.`);
      }
      return;
    }

    const addRes = addBuyItem({
      productId: product.id,
      sku: product.sku,
      name: product.name,
      slug: product.slug,
      imageUrl: images[0].url,
      quantity: qty,
      maxStock: available,
      unitPrice: product.buyPrice,
      customWidth: params.width,
      customHeight: params.height,
      measurementUnit: params.unit,
      standardUnitsCount: stdUnits,
    });
    if (!addRes.added && addRes.clamped) {
      toast.info(`Maximum available stock (${addRes.maxAllowed}) is already in your cart.`);
    } else {
      toast.success(`Added purchase (${params.width} × ${params.height} ${params.unit}) to cart.`);
    }
  }

  function handleActionClick(action: "RENT" | "BUY" | "CART") {
    if (selectedPreset) {
      proceedWithDimensions({
        action,
        width: selectedPreset.width,
        height: selectedPreset.height,
        unit: selectedPreset.unit,
        preset: true,
      });
      return;
    }
    if (action === "RENT") {
      window.location.assign(`/products/${product.slug}/rental-quotation`);
    } else if (action === "BUY") {
      window.location.assign(`/products/${product.slug}/purchase-quotation`);
    } else {
      const istToday = getTodayDateString("Asia/Kolkata");
      const istTomorrow = addDaysToDateString(istToday, 1);
      if (product.rentEnabled) {
        addRentItem({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          slug: product.slug,
          imageUrl: images[0].url,
          quantity: product.minRentalQty || 1,
          minRentalQty: product.minRentalQty,
          maxRentalQty: product.maxRentalQty,
          unitPrice: BASE_AMOUNT_INR,
          rentalBasis: product.rentalBasis,
          securityDeposit: product.securityDeposit,
          prepBufferDays: product.prepBufferDays,
          startDate: istTomorrow,
          endDate: istTomorrow,
          eventLocation: schedLocation.trim() || "<SITE_LOCATION>",
        });
        toast.success(`Added ${product.name} to cart.`);
      } else {
        addBuyItem({
          productId: product.id,
          sku: product.sku,
          name: product.name,
          slug: product.slug,
          imageUrl: images[0].url,
          quantity: 1,
          maxStock: available,
          unitPrice: product.buyPrice,
        });
        toast.success(`Added ${product.name} to cart.`);
      }
    }
  }

  const specs = Array.isArray(product.technicalSpecs) ? product.technicalSpecs : [];

  return (
    <div className="space-y-10">
      <div className="flex items-center gap-2 text-[13px] text-[#3d594c]">
        <Link
          href="/products"
          prefetch={false}
          className="hover:text-[#0b2e22] transition-colors"
        >
          ← Back to Products
        </Link>
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* LEFT: Gallery + Zoom */}
        <div className="lg:col-span-6 space-y-3 lg:sticky lg:top-24 self-start">
          <div className="corner-card rounded-md overflow-hidden bg-white relative group">
            <img
              src={activeImage}
              alt={product.name}
              className="w-full aspect-[4/3] object-cover cursor-zoom-in"
              onClick={() => setZoomOpen(true)}
            />
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 border border-black/15 text-[12px] font-medium hover:bg-[#0b2e22] hover:text-white transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
              Zoom
            </button>
          </div>

          {images.length > 1 && (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
              {images.map((img) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setActiveImage(img.url)}
                  className={`rounded-md overflow-hidden border transition-all cursor-pointer aspect-[4/3] ${
                    activeImage === img.url
                      ? "border-[#0b2e22] ring-2 ring-[#5fd194]"
                      : "border-black/10 opacity-75 hover:opacity-100"
                  }`}
                >
                  <img
                    src={img.url}
                    alt={img.altText || product.name}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT: Product Information, Pricing & Booking CTAs */}
        <div className="lg:col-span-6 space-y-6">
          <div className="corner-card rounded-md p-6 sm:p-8 bg-white">
            <div className="flex flex-wrap items-center justify-end gap-2 mb-3">
              <span className="text-[12px] font-mono text-[#5b7669]">{product.sku}</span>
            </div>

            <h1 className="text-[28px] sm:text-[34px] font-semibold text-[#0b2e22] leading-tight">
              {product.name}
            </h1>
            <p className="mt-3 text-[15px] text-[#3d594c] leading-relaxed">
              {product.description}
            </p>

            {/* Availability */}
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-full text-[12px] font-medium border ${
                  available > 0
                    ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                    : "bg-red-50 text-red-800 border-red-200"
                }`}
              >
                {available > 0 ? `Available: ${available} unit(s)` : "Currently Out of Stock"}
              </span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[12px] border border-black/10 bg-[#f2f7f4] text-[#1d3c30]">
                Condition: {product.condition.replace("_", " ")}
              </span>
              {product.rentEnabled && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[12px] border border-black/10 bg-[#f2f7f4] text-[#1d3c30]">
                  Prep Buffer: {product.prepBufferDays} day(s)
                </span>
              )}
            </div>

            {/* Pricing Grid */}
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-md border border-black/10 bg-[#f2f7f4]">
                <p className="text-[11px] uppercase tracking-[0.08em] text-[#5b7669] font-semibold">
                  Purchase Price
                </p>
                <p className="text-[22px] font-semibold text-[#0b2e22] mt-1">
                  {product.buyEnabled ? formatCurrency(product.buyPrice) : "Disabled"}
                </p>
                <p className="text-[12px] text-[#4c695b] mt-0.5">
                  {product.buyEnabled ? "One-time purchase" : "Available for rental only"}
                </p>
              </div>
              <div className="p-4 rounded-md border border-black/10 bg-[#f2f7f4]">
                <p className="text-[11px] uppercase tracking-[0.08em] text-[#5b7669] font-semibold">
                  Rental Rate (Daily)
                </p>
                <p className="text-[22px] font-semibold text-[#0b2e22] mt-1">
                  {product.rentEnabled
                    ? selectedPreset
                      ? `${formatCurrency(computeDailyRentalRateForSize(selectedPreset))} / day`
                      : `₹${BASE_AMOUNT_INR} per standard unit`
                    : "Disabled"}
                </p>
                <p className="text-[12px] text-[#4c695b] mt-0.5">
                  {product.rentEnabled
                    ? product.securityDeposit
                      ? `Deposit: ${formatCurrency(product.securityDeposit)}`
                      : `Qty: ${product.minRentalQty}–${product.maxRentalQty}`
                    : "Available for purchase only"}
                </p>
              </div>
            </div>

            {/* Standard Screen Dimension(s) — no Customise option on standard catalog products */}
            {dimPresets.length === 1 && (
              <div className="mt-5 p-3.5 rounded-md border border-emerald-200/90 bg-[#f2f7f4] flex items-center gap-2 text-[13.5px] font-semibold text-[#0b2e22]">
                <Ruler className="w-4 h-4 text-[#0e7a4d] shrink-0" />
                <span>Standard Screen Size:</span>
                <span className="font-mono text-[#0e7a4d]">
                  {formatDimensionOptionLabel(dimPresets[0])}
                </span>
              </div>
            )}
            {dimPresets.length > 1 && (
              <div className="mt-5 p-4 rounded-md border border-black/10 bg-[#f2f7f4]/70 space-y-2.5">
                <p className="text-[11.5px] uppercase tracking-[0.08em] text-[#0b2e22] font-semibold">
                  Available Screen Dimensions
                </p>
                <div className="flex flex-wrap gap-2">
                  {dimPresets.map((opt) => {
                    const active = selectedPreset?.id === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSelectedDimId(opt.id)}
                        aria-pressed={active}
                        className={`px-3.5 py-2 rounded-md text-[13px] font-semibold border transition-all cursor-pointer ${
                          active
                            ? "bg-[#0b2e22] text-[#a0cb3a] border-[#0b2e22] shadow-sm"
                            : "bg-white text-[#1d3c30] border-black/15 hover:border-[#0e7a4d]"
                        }`}
                      >
                        {formatDimensionOptionLabel(opt)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Three clear actions — Rent Now primary, Buy Now, Add to Cart */}
            <div className="mt-6 space-y-3">
              {product.rentEnabled && (
                <button
                  type="button"
                  id="product-rent-now-btn"
                  onClick={() => handleActionClick("RENT")}
                  className="btn-primary w-full !py-3.5 !text-[15.5px] font-bold cursor-pointer"
                >
                  <Calendar className="w-4 h-4" />
                  Rent Now
                </button>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {product.buyEnabled && (
                  <button
                    type="button"
                    id="product-buy-now-btn"
                    disabled={available <= 0}
                    onClick={() => handleActionClick("BUY")}
                    className="btn-secondary w-full !py-3 !text-[14px] cursor-pointer disabled:opacity-50"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    {available > 0 ? "Buy Now" : "Buy Now (Out of Stock)"}
                  </button>
                )}

                <button
                  type="button"
                  id="product-add-cart-btn"
                  onClick={() => handleActionClick("CART")}
                  className="btn-secondary w-full !py-3 !text-[14px] cursor-pointer"
                >
                  <ShoppingCart className="w-4 h-4" />
                  Add to Cart
                </button>
              </div>
            </div>

            {product.buyEnabled || product.rentEnabled ? (
              selectedPreset ? (
                <p className="mt-3 text-[12px] text-[#4c695b]">
                  Standard size:{" "}
                  <strong className="text-[#0b2e22]">
                    {formatDimensionOptionLabel(selectedPreset)}
                  </strong>
                  . Proceed directly with <strong>Rent Now</strong>, <strong>Buy Now</strong>, or{" "}
                  <strong>Add to Cart</strong>.
                </p>
              ) : null
            ) : (
              <p className="mt-4 text-[13px] text-[#4c695b]">
                This product is currently unavailable for purchase or rental.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Specs, Conditions & Terms */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="corner-card rounded-md p-6 bg-white">
          <h3 className="text-[17px] font-semibold text-[#0b2e22] mb-4">
            Technical Specifications
          </h3>
          {specs.length > 0 ? (
            <dl className="divide-y divide-black/[0.08] text-[13px]">
              {specs.map((spec, idx) => (
                <div key={idx} className="py-2.5 flex items-center justify-between gap-4">
                  <dt className="text-[#4c695b]">{spec.label}</dt>
                  <dd className="font-medium text-[#0b2e22] text-right">{spec.value}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="text-[14px] text-[#3d594c]">&lt;FEATURES&gt;</p>
          )}
        </section>

        <section className="corner-card rounded-md p-6 bg-white">
          <h3 className="text-[17px] font-semibold text-[#0b2e22] mb-4">Rental Conditions</h3>
          <p className="text-[14px] text-[#3d594c] leading-relaxed">
            {product.rentalConditions ||
              "Rental conditions and preparation buffers are configured by the administrator."}
          </p>
        </section>

        <section className="corner-card rounded-md p-6 bg-white space-y-3">
          <h3 className="text-[17px] font-semibold text-[#0b2e22]">
            {TERMS_AND_CONDITIONS_TITLE}
          </h3>
          {product.termsConditions && product.termsConditions.includes("Validity : 3 Days") ? (
            <p className="text-[13px] text-[#3d594c] leading-relaxed whitespace-pre-line">
              {product.termsConditions}
            </p>
          ) : (
            <>
              {product.termsConditions && product.termsConditions.trim() && (
                <p className="text-[13.5px] text-[#3d594c] leading-relaxed whitespace-pre-line">
                  {product.termsConditions}
                </p>
              )}
              <div className="space-y-1.5 text-[13px] text-[#3d594c] leading-relaxed pt-1 border-t border-black/[0.06]">
                {TERMS_AND_CONDITIONS_LINES.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Image Zoom Lightbox */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-white text-[#0b2e22] flex items-center justify-center cursor-pointer"
            onClick={() => setZoomOpen(false)}
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={activeImage}
            alt={product.name}
            className="max-w-full max-h-[88vh] object-contain rounded-md"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      <AddToCartRentModal
        open={rentCartOpen}
        product={{
          id: product.id,
          sku: product.sku,
          name: product.name,
          slug: product.slug,
          imageUrl: images[0].url,
          rentPrice: product.rentPrice,
          rentalBasis: product.rentalBasis,
          minRentalQty: product.minRentalQty,
          maxRentalQty: product.maxRentalQty,
          securityDeposit: product.securityDeposit,
          prepBufferDays: product.prepBufferDays,
        }}
        onClose={() => setRentCartOpen(false)}
      />

      {bookingMode && (
        <BookingFormModal
          open={true}
          mode={bookingMode}
          product={product}
          initialStartDate={bookingMode === "RENT" ? schedStart : undefined}
          initialEndDate={bookingMode === "RENT" ? schedEnd : undefined}
          initialQuantity={bookingMode === "RENT" ? schedQty : 1}
          taxRatePercent={taxRatePercent}
          customMeasurements={bookingMode === "RENT" && isCustomSize ? measurements : null}
          onClose={() => setBookingMode(null)}
          onSuccess={(requestCode, message) => {
            setBookingMode(null);
            setConfirmState({ requestCode, message });
          }}
        />
      )}

      {confirmState && (
        <BookingConfirmationModal
          open={true}
          requestCode={confirmState.requestCode}
          message={confirmState.message}
          closeHref={initialSubmittedCode ? "/my-bookings" : undefined}
          onClose={() => setConfirmState(null)}
        />
      )}
    </div>
  );
}
