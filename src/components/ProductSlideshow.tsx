"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ProductCard, type CatalogProduct } from "@/components/ProductCard";

const AUTO_INTERVAL_MS = 4000;

export function ProductSlideshow({ products }: { products: CatalogProduct[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visibleCount, setVisibleCount] = useState(4);

  useEffect(() => {
    function updateVisible() {
      const w = window.innerWidth;
      if (w < 640) setVisibleCount(1);
      else if (w < 1024) setVisibleCount(2);
      else if (w < 1280) setVisibleCount(3);
      else setVisibleCount(4);
    }
    updateVisible();
    window.addEventListener("resize", updateVisible);
    return () => window.removeEventListener("resize", updateVisible);
  }, []);

  const total = products.length;
  const effectiveVisible = Math.min(visibleCount, Math.max(1, total));
  const maxIndex = Math.max(0, total - effectiveVisible);

  useEffect(() => {
    if (index > maxIndex) setIndex(maxIndex);
  }, [index, maxIndex]);

  useEffect(() => {
    if (maxIndex <= 0 || paused) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev >= maxIndex ? 0 : prev + 1));
    }, AUTO_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [maxIndex, paused]);

  if (total === 0) {
    return (
      <div className="corner-card rounded-md p-10 text-center text-[14px] text-[#4c695b]">
        No featured products are currently active.
      </div>
    );
  }

  const itemWidthPct = 100 / effectiveVisible;
  const translatePct = index * itemWidthPct;
  const slidePages = maxIndex + 1;

  return (
    <div
      className="space-y-5"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {/* Track viewport */}
      <div className="overflow-hidden -mx-2.5 px-0.5 py-2">
        <div
          className="flex transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
          style={{ transform: `translate3d(-${translatePct}%, 0, 0)` }}
        >
          {products.map((product) => (
            <div
              key={product.id}
              className="shrink-0 px-2.5 flex flex-col"
              style={{ width: `${itemWidthPct}%` }}
            >
              <div className="h-full flex flex-col">
                <ProductCard product={product} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Controls & live progress bar */}
      {slidePages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          {/* Progress dots */}
          <div className="flex items-center gap-2">
            {Array.from({ length: slidePages }).map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIndex(i)}
                aria-label={`Go to slide ${i + 1}`}
                className={`relative h-2 rounded-full overflow-hidden transition-all duration-300 cursor-pointer ${
                  i === index
                    ? "w-10 bg-[#0e7a4d]/20"
                    : "w-2 bg-[#0e7a4d]/25 hover:bg-[#0e7a4d]/50"
                }`}
              >
                {i === index && (
                  <span
                    key={`p-${index}-${paused}`}
                    className="absolute inset-0 bg-gradient-to-r from-[#0e7a4d] via-[#10b981] to-[#a0cb3a] origin-left rounded-full"
                    style={{
                      animation: paused
                        ? "none"
                        : `slide-progress ${AUTO_INTERVAL_MS}ms linear forwards`,
                      transform: paused ? "scaleX(1)" : undefined,
                    }}
                  />
                )}
              </button>
            ))}
            <span className="ml-2 text-[11.5px] font-medium text-[#517062] tabular-nums">
              {index + 1} / {slidePages}
            </span>
          </div>

          {/* Prev / Next */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev <= 0 ? maxIndex : prev - 1))}
              aria-label="Previous products"
              className="w-9 h-9 rounded-full bg-white border border-[#0e7a4d]/20 text-[#07291d] hover:bg-gradient-to-r hover:from-[#07291d] hover:to-[#0e7a4d] hover:text-white hover:border-transparent flex items-center justify-center transition-all cursor-pointer shadow-sm"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev >= maxIndex ? 0 : prev + 1))}
              aria-label="Next products"
              className="w-9 h-9 rounded-full bg-gradient-to-r from-[#07291d] to-[#0e7a4d] text-white hover:from-[#0e7a4d] hover:to-[#10b981] flex items-center justify-center transition-all cursor-pointer shadow-sm"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
