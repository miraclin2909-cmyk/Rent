"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Calendar, Ruler, ShoppingBag, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/format";
import { BASE_AMOUNT_INR, computeMeasurementPricing } from "@/lib/measurements";
import {
  DEFAULT_PRODUCT_DIMENSIONS,
  computeDailyRentalRateForSize,
  formatDimensionOptionLabel,
  type DimensionOption,
  type ProductDimensionConfig,
} from "@/lib/product-dimensions";
import { addDaysToDateString, getTodayDateString } from "@/lib/rental-dates";
import { useCart } from "@/components/CartProvider";
import { type FeatureItem } from "@/components/ProductFeaturesModal";

export interface CatalogProduct {
  id: string;
  sku: string;
  name: string;
  slug: string;
  shortDescription: string;
  buyPrice: number | null;
  rentPrice: number | null;
  rentalBasis: "DAILY" | "WEEKLY" | "MONTHLY";
  minRentalQty?: number;
  maxRentalQty?: number;
  securityDeposit?: number | null;
  prepBufferDays?: number;
  buyEnabled: boolean;
  rentEnabled: boolean;
  isFeatured: boolean;
  category: { id: string; name: string; slug: string };
  images: Array<{ url: string; altText?: string }>;
  features?: FeatureItem[];
  inventory?: { availableQuantity: number; totalQuantity: number } | null;
  dimensionConfig?: ProductDimensionConfig;
}

export function ProductCard({
  product,
}: {
  product: CatalogProduct;
  onQuickBook?: (product: CatalogProduct, mode: "BUY" | "RENT") => void;
}) {
  const { addBuyItem, addRentItem } = useCart();

  const dimConfig = product.dimensionConfig ?? DEFAULT_PRODUCT_DIMENSIONS;
  const presets = dimConfig.options;

  const [selectedId, setSelectedId] = useState<string>(() =>
    presets.length > 0 ? presets[0].id : ""
  );

  const selectedPreset: DimensionOption | null = useMemo(
    () => presets.find((p) => p.id === selectedId) ?? presets[0] ?? null,
    [presets, selectedId]
  );

  const primaryImage = product.images[0]?.url || "/images/product-1.jpg";
  const available = product.inventory?.availableQuantity ?? 0;

  function handleActionClick(action: "RENT" | "BUY" | "CART") {
    const qs = new URLSearchParams();
    if (selectedPreset) {
      qs.set("w", String(selectedPreset.width));
      qs.set("h", String(selectedPreset.height));
      qs.set("unit", selectedPreset.unit);
      qs.set("preset", "1");
    }
    const querySuffix = qs.toString() ? `?${qs.toString()}` : "";

    if (action === "RENT") {
      window.location.assign(`/products/${product.slug}/rental-quotation${querySuffix}`);
      return;
    }
    if (action === "BUY") {
      window.location.assign(`/products/${product.slug}/purchase-quotation${querySuffix}`);
      return;
    }

    const pricing = selectedPreset
      ? computeMeasurementPricing({
          width: selectedPreset.width,
          height: selectedPreset.height,
          unit: selectedPreset.unit,
        })
      : null;
    const stdUnits = pricing ? pricing.areaRatio : 1;
    const dimLabel = selectedPreset ? ` (${formatDimensionOptionLabel(selectedPreset)})` : "";

    if (product.rentEnabled) {
      const today = getTodayDateString("Asia/Kolkata");
      const tomorrow = addDaysToDateString(today, 1);
      const addRes = addRentItem({
        productId: product.id,
        sku: product.sku,
        name: product.name,
        slug: product.slug,
        imageUrl: primaryImage,
        quantity: product.minRentalQty || 1,
        minRentalQty: product.minRentalQty,
        maxRentalQty: product.maxRentalQty,
        unitPrice: BASE_AMOUNT_INR,
        rentalBasis: product.rentalBasis,
        securityDeposit: product.securityDeposit,
        prepBufferDays: product.prepBufferDays,
        startDate: tomorrow,
        endDate: tomorrow,
        eventLocation: "<SITE_LOCATION>",
        ...(selectedPreset
          ? {
              customWidth: selectedPreset.width,
              customHeight: selectedPreset.height,
              measurementUnit: selectedPreset.unit,
              standardUnitsCount: stdUnits,
            }
          : {}),
      });
      if (!addRes.added && addRes.clamped) {
        toast.info(`Maximum rental quantity (${addRes.maxAllowed}) is already in your cart.`);
      } else {
        toast.success(`Added rental${dimLabel} to cart.`);
      }
      return;
    }

    const addRes = addBuyItem({
      productId: product.id,
      sku: product.sku,
      name: product.name,
      slug: product.slug,
      imageUrl: primaryImage,
      quantity: 1,
      maxStock: available,
      unitPrice: product.buyPrice,
      ...(selectedPreset
        ? {
            customWidth: selectedPreset.width,
            customHeight: selectedPreset.height,
            measurementUnit: selectedPreset.unit,
            standardUnitsCount: stdUnits,
          }
        : {}),
    });
    if (!addRes.added && addRes.clamped) {
      toast.info(`Maximum available stock (${addRes.maxAllowed}) is already in your cart.`);
    } else {
      toast.success(`Added purchase${dimLabel} to cart.`);
    }
  }

  return (
    <article className="corner-card corner-card-hover rounded-md flex flex-col overflow-hidden group h-full">
      <Link
        href={`/products/${product.slug}`}
        prefetch={false}
        className="relative block aspect-[4/3] bg-[#dce9e1] overflow-hidden"
      >
        <img
          src={primaryImage}
          alt={product.name}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
        <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
          {product.isFeatured && (
            <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-[#a0cb3a] to-[#56d692] text-[#062419] text-[10px] font-bold uppercase tracking-wider shadow-sm">
              Featured
            </span>
          )}
          <span
            className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider border ${
              available > 0
                ? "bg-white/95 text-emerald-800 border-emerald-200"
                : "bg-white/95 text-red-700 border-red-200"
            }`}
          >
            {available > 0 ? `In Stock (${available})` : "Out of Stock"}
          </span>
        </div>
      </Link>

      <div className="p-5 flex-1 flex flex-col">
        <div className="flex items-center justify-end gap-2 mb-1.5">
          <span className="text-[11px] font-mono text-[#5b7669] shrink-0">{product.sku}</span>
        </div>

        <Link href={`/products/${product.slug}`} prefetch={false}>
          <h3 className="text-[17px] font-semibold text-[#0b2e22] leading-snug group-hover:text-[#136c45] transition-colors">
            {product.name}
          </h3>
        </Link>
        <p className="text-[13px] text-[#3d594c] mt-1.5 line-clamp-2 flex-1">
          {product.shortDescription}
        </p>

        {/* Standard Screen Dimension(s) — no Customise option on standard catalog products */}
        {presets.length === 1 && (
          <div className="mt-3 pt-3 border-t border-black/[0.06]">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#f2f7f4] border border-emerald-200/80 text-[11px] font-semibold text-[#0b2e22]">
              <Ruler className="w-3 h-3 text-[#0e7a4d]" />
              Size: {formatDimensionOptionLabel(presets[0])}
            </span>
          </div>
        )}
        {presets.length > 1 && (
          <div className="mt-3 pt-3 border-t border-black/[0.06] space-y-1.5">
            <p className="text-[10.5px] uppercase tracking-[0.08em] font-semibold text-[#4c695b]">
              Select Size
            </p>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((opt) => {
                const active = selectedPreset?.id === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedId(opt.id)}
                    aria-pressed={active}
                    className={`px-2 py-1 rounded text-[10.5px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? "bg-[#0b2e22] text-[#a0cb3a] border-[#0b2e22] shadow-sm"
                        : "bg-[#f2f7f4] text-[#1d3c30] border-black/10 hover:border-[#0e7a4d]"
                    }`}
                  >
                    {formatDimensionOptionLabel(opt)}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Pricing row — Rental highlighted first */}
        <div className="mt-3.5 pt-3 border-t border-black/[0.08] grid grid-cols-2 gap-2 text-[12px]">
          <div>
            <p className="text-[#0e7a4d] font-semibold">Rental</p>
            <p className="font-bold text-[#0e7a4d] leading-tight">
              {product.rentEnabled
                ? selectedPreset
                  ? `${formatCurrency(computeDailyRentalRateForSize(selectedPreset))} / day`
                  : "₹125 per standard unit"
                : "Not Enabled"}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[#5b7669]">Purchase</p>
            <p className="font-semibold text-[#0b2e22]">
              {product.buyEnabled
                ? product.buyPrice
                  ? formatCurrency(product.buyPrice)
                  : "Quote"
                : "Not Enabled"}
            </p>
          </div>
        </div>

        {/* Actions — Rent Now Primary + Buy Now + Add to Cart */}
        <div className="mt-4 space-y-2">
          {product.rentEnabled && (
            <button
              type="button"
              onClick={() => handleActionClick("RENT")}
              className="btn-primary w-full !py-2.5 !px-3 !text-[13px] font-bold cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              Rent Now
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={!product.buyEnabled || available <= 0}
              onClick={() => handleActionClick("BUY")}
              className="btn-secondary w-full !py-1.5 !px-2 !text-[11.5px] whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <ShoppingBag className="w-3 h-3 shrink-0" />
              Buy Now
            </button>
            <button
              type="button"
              onClick={() => handleActionClick("CART")}
              className="btn-secondary w-full !py-1.5 !px-2 !text-[11.5px] whitespace-nowrap cursor-pointer"
            >
              <ShoppingCart className="w-3 h-3 shrink-0" />
              Add to Cart
            </button>
          </div>

          <Link
            href={`/products/${product.slug}`}
            prefetch={false}
            className="w-full inline-flex items-center justify-center gap-1 pt-1 text-[11.5px] font-medium text-[#136c45] hover:text-[#0b2e22] no-underline"
          >
            View Details
            <ArrowUpRight className="w-3 h-3 shrink-0" />
          </Link>
        </div>
      </div>
    </article>
  );
}
