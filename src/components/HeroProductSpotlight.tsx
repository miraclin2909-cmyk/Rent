"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CatalogProduct } from "@/components/ProductCard";

const SLIDE_INTERVAL_MS = 4500;

// Dedicated homepage slide images — completely independent from product images
const HERO_SLIDES = [
  { id: "slide-1", src: "/images/slides/slide-1.png", alt: "Homepage Slide 1" },
  { id: "slide-2", src: "/images/slides/slide-2.png", alt: "Homepage Slide 2" },
  { id: "slide-3", src: "/images/slides/slide-3.png", alt: "Homepage Slide 3" },
  { id: "slide-4", src: "/images/slides/slide-4.png", alt: "Homepage Slide 4" },
] as const;

export function HeroProductSpotlight({ products: _products }: { products?: CatalogProduct[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  const count = HERO_SLIDES.length;

  useEffect(() => {
    if (count <= 1 || paused) return;
    const timer = setInterval(() => {
      setIndex((prev) => (prev + 1) % count);
    }, SLIDE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [count, paused]);

  const active = HERO_SLIDES[index % count];

  return (
    <div
      className="relative w-full h-[240px] sm:h-[360px] md:h-[460px] lg:h-[540px] xl:h-[600px] overflow-hidden bg-[#041810] select-none"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      {/* Keep all slides mounted & crossfade smoothly to eliminate blank frames */}
      <Link
        href="/products"
        prefetch={false}
        aria-label={`Explore products — ${active.alt}`}
        className="block relative w-full h-full"
      >
        {HERO_SLIDES.map((slide, i) => {
          const isActive = i === index;
          return (
            <img
              key={slide.id}
              src={slide.src}
              alt={slide.alt}
              loading="eager"
              decoding="async"
              className={`absolute inset-0 w-full h-full object-cover object-center transition-opacity duration-700 ease-in-out ${
                isActive ? "opacity-100 z-[1]" : "opacity-0 z-0 pointer-events-none"
              }`}
            />
          );
        })}
      </Link>

      {/* Minimal edge scrims only (keeps full image crisp and vibrant) */}
      <div className="absolute inset-x-0 top-0 h-20 z-[2] bg-gradient-to-b from-[#041810]/35 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-20 z-[2] bg-gradient-to-t from-[#041810]/40 to-transparent pointer-events-none" />

      {/* Top badges */}
      <div className="absolute z-[3] top-4 left-4 right-4 sm:top-5 sm:left-6 sm:right-6 flex items-center justify-between gap-2 pointer-events-none">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#062419]/80 backdrop-blur-md border border-[#a0cb3a]/45 text-[11px] font-bold uppercase tracking-wider text-[#a0cb3a] shadow-sm">
          <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-live-dot" />
          Spotlight {index + 1}/{count}
        </span>
        <span className="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider backdrop-blur-md border shadow-sm bg-[#062419]/80 text-[#72eba8] border-[#56d692]/50">
          Buy · Rent
        </span>
      </div>

      {/* Prev / Next arrows */}
      {count > 1 && (
        <div className="absolute z-[3] inset-y-0 left-0 right-0 flex items-center justify-between px-3 sm:px-5 pointer-events-none">
          <button
            type="button"
            onClick={() => setIndex((prev) => (prev - 1 + count) % count)}
            aria-label="Previous spotlight slide"
            className="pointer-events-auto w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#062419]/75 backdrop-blur-md border border-white/25 text-white hover:bg-[#a0cb3a] hover:text-[#062419] hover:border-[#a0cb3a] flex items-center justify-center transition-colors cursor-pointer shadow-lg"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => setIndex((prev) => (prev + 1) % count)}
            aria-label="Next spotlight slide"
            className="pointer-events-auto w-9 h-9 sm:w-11 sm:h-11 rounded-full bg-[#062419]/75 backdrop-blur-md border border-white/25 text-white hover:bg-[#a0cb3a] hover:text-[#062419] hover:border-[#a0cb3a] flex items-center justify-center transition-colors cursor-pointer shadow-lg"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Sleek segmented progress bar along bottom edge */}
      {count > 1 && (
        <div className="absolute z-[3] bottom-4 sm:bottom-5 left-1/2 -translate-x-1/2 w-[min(92%,420px)] flex items-center gap-2">
          {HERO_SLIDES.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Show slide ${i + 1}`}
              className="relative flex-1 h-1.5 rounded-full bg-white/35 overflow-hidden cursor-pointer shadow-sm"
            >
              {i === index && (
                <span
                  key={`bar-${index}-${paused}`}
                  className="absolute inset-0 bg-gradient-to-r from-[#a0cb3a] to-[#56d692] origin-left"
                  style={{
                    animation: paused
                      ? "none"
                      : `slide-progress ${SLIDE_INTERVAL_MS}ms linear forwards`,
                    transform: paused ? "scaleX(1)" : undefined,
                  }}
                />
              )}
              {i < index && <span className="absolute inset-0 bg-[#56d692]/80" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
