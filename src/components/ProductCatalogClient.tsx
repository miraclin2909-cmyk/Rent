"use client";

import { useEffect, useState, useCallback, useRef, useMemo, type FormEvent } from "react";
import { AlertCircle, Search, SlidersHorizontal, PackageOpen, X } from "lucide-react";
import { ProductCard, type CatalogProduct } from "@/components/ProductCard";
import { BookingFormModal, type BookableProduct } from "@/components/BookingFormModal";
import { BookingConfirmationModal } from "@/components/BookingConfirmationModal";
import { replaceCurrentNavigationUrl } from "@/lib/nav-history";

interface CategoryOption {
  id: string;
  name: string;
  slug: string;
}

interface InitialFilters {
  q?: string;
  category?: string;
  mode?: string;
  availability?: string;
  featured?: string;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  page?: number;
}

interface FilterState {
  q: string;
  category: string;
  mode: string;
  availability: string;
  featured: boolean;
  minPrice: string;
  maxPrice: string;
  sort: string;
  page: number;
}

function normalizeFilters(raw: InitialFilters = {}): FilterState {
  const f = (raw.featured || "").trim().toLowerCase();
  return {
    q: raw.q || "",
    category: raw.category || "",
    mode: (raw.mode || "").toUpperCase(),
    availability: (raw.availability || "").toLowerCase(),
    featured: f === "true" || f === "on" || f === "1",
    minPrice: raw.minPrice || "",
    maxPrice: raw.maxPrice || "",
    sort: (raw.sort || "newest").toLowerCase(),
    page: Math.max(1, Number(raw.page) || 1),
  };
}

function serializeFilterParams(
  state: FilterState,
  opts?: { includePagination?: boolean }
): URLSearchParams {
  const params = new URLSearchParams();
  if (state.q.trim()) params.set("q", state.q.trim());
  if (state.category) params.set("category", state.category);
  if (state.mode) params.set("mode", state.mode);
  if (state.availability) params.set("availability", state.availability);
  if (state.featured) params.set("featured", "true");
  if (state.minPrice.trim() !== "") params.set("minPrice", state.minPrice.trim());
  if (state.maxPrice.trim() !== "") params.set("maxPrice", state.maxPrice.trim());
  if (opts?.includePagination) {
    params.set("sort", state.sort || "newest");
    params.set("page", String(state.page));
    params.set("limit", "12");
  } else {
    if (state.sort && state.sort !== "newest") params.set("sort", state.sort);
    if (state.page > 1) params.set("page", String(state.page));
  }
  return params;
}

function buildFilterHref(state: FilterState): string {
  const qs = serializeFilterParams(state, { includePagination: false }).toString();
  return qs ? `/products?${qs}` : "/products";
}

export function ProductCatalogClient({
  categories,
  initialFilters = {},
  initialProducts = [],
  initialTotal = 0,
  initialTotalPages,
}: {
  categories: CategoryOption[];
  initialFilters?: InitialFilters;
  initialProducts?: CatalogProduct[];
  initialTotal?: number;
  initialTotalPages?: number;
}) {
  const normalizedInitial = useMemo(
    () => normalizeFilters(initialFilters),
    [
      initialFilters.q,
      initialFilters.category,
      initialFilters.mode,
      initialFilters.availability,
      initialFilters.featured,
      initialFilters.minPrice,
      initialFilters.maxPrice,
      initialFilters.sort,
      initialFilters.page,
    ]
  );

  const initialKey = useMemo(
    () => buildFilterHref(normalizedInitial),
    [normalizedInitial]
  );

  const [filters, setFilters] = useState<FilterState>(normalizedInitial);
  const [products, setProducts] = useState<CatalogProduct[]>(initialProducts);
  const [total, setTotal] = useState(initialTotal);
  const [totalPages, setTotalPages] = useState(
    initialTotalPages ?? Math.max(1, Math.ceil(initialTotal / 12))
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bookingModal, setBookingModal] = useState<{
    product: BookableProduct;
    mode: "BUY" | "RENT";
  } | null>(null);

  const [confirmModal, setConfirmModal] = useState<{
    requestCode: string;
    message: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const skipNextFetchRef = useRef(true);
  const lastFetchedUrlRef = useRef(initialKey);

  // Sync local state whenever server searchParams / initialProducts change (e.g. clicking category links or Reset)
  useEffect(() => {
    skipNextFetchRef.current = true;
    lastFetchedUrlRef.current = initialKey;
    setFilters(normalizedInitial);
    setProducts(initialProducts);
    setTotal(initialTotal);
    setTotalPages(initialTotalPages ?? Math.max(1, Math.ceil(initialTotal / 12)));
    setError(null);
    setLoading(false);
  }, [initialKey, normalizedInitial, initialProducts, initialTotal, initialTotalPages]);

  const fetchWithState = useCallback(async (nextState: FilterState) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const nextHref = buildFilterHref(nextState);
      lastFetchedUrlRef.current = nextHref;

      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", nextHref);
        replaceCurrentNavigationUrl(nextHref);
      }

      const apiParams = serializeFilterParams(nextState, { includePagination: true });
      const res = await fetch(`/api/products?${apiParams.toString()}`, {
        cache: "no-store",
        credentials: "include",
        signal: controller.signal,
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => null);
        setError(errData?.error || "Failed to load filtered products.");
        return;
      }

      const data = await res.json();
      setProducts(data.products ?? []);
      setTotal(data.pagination?.total ?? 0);
      setTotalPages(data.pagination?.totalPages ?? 1);
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") {
        return;
      }
      setError("Network error while updating catalogue filters. Please try again.");
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }, []);

  // Debounced auto-update when hydrated client controls change
  useEffect(() => {
    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      return;
    }
    const currentHref = buildFilterHref(filters);
    if (currentHref === lastFetchedUrlRef.current) {
      return;
    }
    const timer = setTimeout(() => {
      void fetchWithState(filters);
    }, 220);
    return () => clearTimeout(timer);
  }, [filters, fetchWithState]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  function updateFilter<K extends keyof FilterState>(key: K, value: FilterState[K]) {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      ...(key === "page" ? {} : { page: 1 }),
    }));
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const nextState = normalizeFilters({
      q: String(formData.get("q") || ""),
      category: String(formData.get("category") || ""),
      mode: String(formData.get("mode") || ""),
      availability: String(formData.get("availability") || ""),
      featured: formData.get("featured") ? "true" : "",
      minPrice: String(formData.get("minPrice") || ""),
      maxPrice: String(formData.get("maxPrice") || ""),
      sort: String(formData.get("sort") || "newest"),
      page: 1,
    });
    skipNextFetchRef.current = true;
    setFilters(nextState);
    void fetchWithState(nextState);
  }

  function applyImmediate(nextState: FilterState) {
    skipNextFetchRef.current = true;
    setFilters(nextState);
    void fetchWithState(nextState);
  }

  const priceRangeInvalid = useMemo(() => {
    const minVal = filters.minPrice.trim() !== "" ? Number(filters.minPrice) : null;
    const maxVal = filters.maxPrice.trim() !== "" ? Number(filters.maxPrice) : null;
    return (
      minVal !== null &&
      maxVal !== null &&
      Number.isFinite(minVal) &&
      Number.isFinite(maxVal) &&
      minVal > maxVal
    );
  }, [filters.minPrice, filters.maxPrice]);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; href: string; nextState: FilterState }> = [];
    if (filters.q.trim()) {
      const next = { ...filters, q: "", page: 1 };
      chips.push({
        key: "q",
        label: `Search: "${filters.q.trim()}"`,
        href: buildFilterHref(next),
        nextState: next,
      });
    }
    if (filters.category) {
      const matched = categories.find(
        (c) => c.slug === filters.category || c.id === filters.category
      );
      const next = { ...filters, category: "", page: 1 };
      chips.push({
        key: "category",
        label: `Category: ${matched?.name || filters.category}`,
        href: buildFilterHref(next),
        nextState: next,
      });
    }
    if (filters.mode) {
      const next = { ...filters, mode: "", page: 1 };
      chips.push({
        key: "mode",
        label: `Type: ${
          filters.mode === "BOTH"
            ? "Buy & Rent"
            : filters.mode === "BUY"
            ? "Buy Enabled"
            : "Rent Enabled"
        }`,
        href: buildFilterHref(next),
        nextState: next,
      });
    }
    if (filters.availability) {
      const next = { ...filters, availability: "", page: 1 };
      chips.push({
        key: "availability",
        label: filters.availability === "in_stock" ? "In Stock" : "Out of Stock",
        href: buildFilterHref(next),
        nextState: next,
      });
    }
    if (filters.featured) {
      const next = { ...filters, featured: false, page: 1 };
      chips.push({
        key: "featured",
        label: "Featured Only",
        href: buildFilterHref(next),
        nextState: next,
      });
    }
    if (filters.minPrice.trim() !== "") {
      const next = { ...filters, minPrice: "", page: 1 };
      chips.push({
        key: "minPrice",
        label: `Min: ₹${filters.minPrice.trim()}`,
        href: buildFilterHref(next),
        nextState: next,
      });
    }
    if (filters.maxPrice.trim() !== "") {
      const next = { ...filters, maxPrice: "", page: 1 };
      chips.push({
        key: "maxPrice",
        label: `Max: ₹${filters.maxPrice.trim()}`,
        href: buildFilterHref(next),
        nextState: next,
      });
    }
    return chips;
  }, [filters, categories]);

  return (
    <div className="space-y-8">
      {/* Filters Bar — native GET form for guaranteed SSR filtering + instant progressive JS enhancement */}
      <form
        method="GET"
        action="/products"
        onSubmit={handleFormSubmit}
        className="corner-card rounded-md p-5 bg-white"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0b2e22]">
            <SlidersHorizontal className="w-4 h-4 text-[#136c45]" />
            Filter &amp; Sort Catalogue
          </div>
          <label className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[#1d3c30] cursor-pointer select-none">
            <input
              type="checkbox"
              name="featured"
              value="true"
              checked={filters.featured}
              onChange={(e) => {
                const next = { ...filters, featured: e.target.checked, page: 1 };
                applyImmediate(next);
              }}
              className="rounded border-black/20 accent-[#136c45]"
            />
            Featured only
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2 relative">
            <Search className="w-4 h-4 text-[#5b7669] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              name="q"
              aria-label="Search products"
              value={filters.q}
              onChange={(e) => updateFilter("q", e.target.value)}
              placeholder="Search by product name or SKU..."
              className="input-field !pl-9"
            />
          </div>

          <select
            name="mode"
            aria-label="Filter by purchase or rental mode"
            value={filters.mode}
            onChange={(e) => {
              const next = { ...filters, mode: e.target.value, page: 1 };
              applyImmediate(next);
            }}
            className="input-field bg-white text-[#0b2e22] appearance-auto cursor-pointer"
          >
            <option value="">Buy / Rent (All)</option>
            <option value="BUY">Buy Enabled</option>
            <option value="RENT">Rent Enabled</option>
            <option value="BOTH">Both Buy &amp; Rent</option>
          </select>

          <select
            name="availability"
            aria-label="Filter by stock availability"
            value={filters.availability}
            onChange={(e) => {
              const next = { ...filters, availability: e.target.value, page: 1 };
              applyImmediate(next);
            }}
            className="input-field bg-white text-[#0b2e22] appearance-auto cursor-pointer"
          >
            <option value="">All Availability</option>
            <option value="in_stock">In Stock</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>

          <select
            name="sort"
            aria-label="Sort products"
            value={filters.sort}
            onChange={(e) => {
              const next = { ...filters, sort: e.target.value, page: 1 };
              applyImmediate(next);
            }}
            className="input-field bg-white text-[#0b2e22] appearance-auto cursor-pointer"
          >
            <option value="newest">Sort: Newest</option>
            <option value="featured">Sort: Featured Products</option>
            <option value="price_asc">Price: Low to High</option>
            <option value="price_desc">Price: High to Low</option>
          </select>
        </div>

        <div className="mt-3 pt-3 border-t border-black/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] text-[#4c695b]">
              {filters.mode === "BUY"
                ? "Purchase price:"
                : filters.mode === "RENT"
                ? "Rental rate:"
                : "Price range:"}
            </span>
            <input
              type="number"
              name="minPrice"
              min={0}
              aria-label="Minimum price"
              value={filters.minPrice}
              onChange={(e) => updateFilter("minPrice", e.target.value)}
              placeholder="Min price"
              className="input-field !w-32 !py-1.5 !text-[13px]"
            />
            <span className="text-[#5b7669] text-[13px]">to</span>
            <input
              type="number"
              name="maxPrice"
              min={0}
              aria-label="Maximum price"
              value={filters.maxPrice}
              onChange={(e) => updateFilter("maxPrice", e.target.value)}
              placeholder="Max price"
              className="input-field !w-32 !py-1.5 !text-[13px]"
            />
            {priceRangeInvalid && (
              <span className="text-[12px] text-amber-700">
                Min price is greater than max price.
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#3d594c]">
            <span>
              {loading ? "Updating..." : `${total} ${total === 1 ? "result" : "results"}`}
            </span>
            <button
              type="submit"
              className="btn-primary !py-1.5 !px-3.5 !text-[12.5px]"
            >
              Apply Filters
            </button>
            <a
              href="/products"
              onClick={(e) => {
                e.preventDefault();
                applyImmediate(normalizeFilters({ sort: "newest", page: 1 }));
              }}
              className="text-[#0b2e22] underline underline-offset-2 hover:text-[#136c45] cursor-pointer"
            >
              Reset filters
            </a>
          </div>
        </div>

        {/* Active filter chips (native links + instant JS) */}
        {activeChips.length > 0 && (
          <div className="mt-3 pt-3 border-t border-black/[0.06] flex flex-wrap items-center gap-2">
            {activeChips.map((chip) => (
              <a
                key={chip.key}
                href={chip.href}
                onClick={(e) => {
                  e.preventDefault();
                  applyImmediate(chip.nextState);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e7f0ea] border border-[#5fd194]/60 text-[12px] font-medium text-[#0f4d32] hover:bg-[#cbe7d7] cursor-pointer no-underline"
              >
                {chip.label}
                <X className="w-3 h-3" />
              </a>
            ))}
          </div>
        )}
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800 flex items-center justify-between gap-3"
        >
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void fetchWithState(filters)}
            className="text-[12px] font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Grid */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="corner-card rounded-md h-[420px] animate-pulse bg-neutral-100" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="corner-card rounded-md p-14 text-center bg-white">
          <PackageOpen className="w-10 h-10 text-[#6c8779] mx-auto mb-3" />
          <h3 className="text-[18px] font-semibold text-[#0b2e22]">No matching products</h3>
          <p className="text-[14px] text-[#3d594c] mt-1 mb-5">
            Try adjusting your category, availability, price range, or search query.
          </p>
          <a
            href="/products"
            onClick={(e) => {
              e.preventDefault();
              applyImmediate(normalizeFilters({ sort: "newest", page: 1 }));
            }}
            className="btn-primary inline-flex no-underline"
          >
            Clear All Filters
          </a>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {products.map((p) => (
            <ProductCard
              key={p.id}
              product={p}
              onQuickBook={async (prod, bookMode) => {
                try {
                  const res = await fetch(`/api/products/${prod.id}`, {
                    credentials: "include",
                    cache: "no-store",
                  });
                  if (res.ok) {
                    const data = await res.json();
                    setBookingModal({ product: data.product, mode: bookMode });
                    return;
                  }
                } catch {
                  // fall back to full product page
                }
                window.location.assign(
                  `/products/${prod.slug}?action=${bookMode.toLowerCase()}`
                );
              }}
            />
          ))}
        </div>
      )}

      {/* Pagination (native links + instant JS) */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-4">
          {filters.page <= 1 ? (
            <span className="btn-secondary !py-1.5 !px-4 opacity-50 pointer-events-none">
              Previous
            </span>
          ) : (
            <a
              href={buildFilterHref({ ...filters, page: Math.max(1, filters.page - 1) })}
              onClick={(e) => {
                e.preventDefault();
                applyImmediate({ ...filters, page: Math.max(1, filters.page - 1) });
              }}
              className="btn-secondary !py-1.5 !px-4 no-underline"
            >
              Previous
            </a>
          )}
          <span className="text-[13px] text-[#3d594c] px-3">
            Page {filters.page} of {totalPages}
          </span>
          {filters.page >= totalPages ? (
            <span className="btn-secondary !py-1.5 !px-4 opacity-50 pointer-events-none">
              Next
            </span>
          ) : (
            <a
              href={buildFilterHref({ ...filters, page: Math.min(totalPages, filters.page + 1) })}
              onClick={(e) => {
                e.preventDefault();
                applyImmediate({ ...filters, page: Math.min(totalPages, filters.page + 1) });
              }}
              className="btn-secondary !py-1.5 !px-4 no-underline"
            >
              Next
            </a>
          )}
        </div>
      )}

      {bookingModal && (
        <BookingFormModal
          open={true}
          mode={bookingModal.mode}
          product={bookingModal.product}
          onClose={() => setBookingModal(null)}
          onSuccess={(requestCode, message) => {
            setBookingModal(null);
            setConfirmModal({ requestCode, message });
          }}
        />
      )}

      {confirmModal && (
        <BookingConfirmationModal
          open={true}
          requestCode={confirmModal.requestCode}
          message={confirmModal.message}
          onClose={() => setConfirmModal(null)}
        />
      )}
    </div>
  );
}
