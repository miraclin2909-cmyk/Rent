"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { differenceInCalendarDays } from "date-fns";
import { AlertCircle, Calendar, CheckCircle2, Loader2, ShoppingCart, X } from "lucide-react";
import { toast } from "sonner";
import { useCart } from "@/components/CartProvider";
import { formatCurrency } from "@/lib/format";
import { calculateInclusiveRentalDays } from "@/lib/rental-dates";
import { BASE_AMOUNT_INR } from "@/lib/measurements";

export interface RentCartProductInput {
  id: string;
  sku: string;
  name: string;
  slug: string;
  imageUrl: string;
  rentPrice: number | null;
  rentalBasis: "DAILY" | "WEEKLY" | "MONTHLY";
  minRentalQty?: number;
  maxRentalQty?: number;
  securityDeposit?: number | null;
  prepBufferDays?: number;
}

export function AddToCartRentModal({
  open,
  product,
  onClose,
}: {
  open: boolean;
  product: RentCartProductInput;
  onClose: () => void;
}) {
  const { addRentItem } = useCart();
  const [mounted, setMounted] = useState(false);

  const today = new Date().toISOString().split("T")[0];
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().split("T")[0];
  const plus3 = new Date(Date.now() + 4 * 86_400_000).toISOString().split("T")[0];

  const [quantity, setQuantity] = useState(product.minRentalQty ?? 1);
  const [startDate, setStartDate] = useState(tomorrow);
  const [endDate, setEndDate] = useState(plus3);
  const [eventLocation, setEventLocation] = useState("");
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState(false);
  const [availResult, setAvailResult] = useState<{
    available: boolean;
    availableForWindow: number;
    bufferDays: number;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const durationDays = useMemo(
    () => calculateInclusiveRentalDays(startDate, endDate),
    [startDate, endDate]
  );

  const estimatedTotal = useMemo(() => {
    if (durationDays <= 0) return null;
    return BASE_AMOUNT_INR * quantity * durationDays;
  }, [durationDays, quantity]);

  useEffect(() => {
    if (!open || durationDays <= 0 || startDate < today) {
      setAvailResult(null);
      setCheckError(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setChecking(true);
      setCheckError(false);
      try {
        const res = await fetch(`/api/products/${product.id}/check-availability`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          signal: controller.signal,
          body: JSON.stringify({ startDate, endDate, quantity }),
        });
        if (res.ok) {
          setAvailResult(await res.json());
        } else {
          setAvailResult(null);
          setCheckError(true);
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setAvailResult(null);
        setCheckError(true);
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, product.id, startDate, endDate, quantity, durationDays, today]);

  if (!mounted || !open) return null;

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    if (startDate < today) {
      toast.error("Start date cannot be in the past.");
      return;
    }
    if (durationDays <= 0) {
      toast.error("End date must be after start date.");
      return;
    }
    if (availResult && !availResult.available) {
      toast.error(`Only ${availResult.availableForWindow} unit(s) available for these dates.`);
      return;
    }
    const result = addRentItem({
      productId: product.id,
      sku: product.sku,
      name: product.name,
      slug: product.slug,
      imageUrl: product.imageUrl,
      quantity: Math.max(product.minRentalQty ?? 1, quantity),
      minRentalQty: product.minRentalQty ?? 1,
      maxRentalQty: product.maxRentalQty ?? 10,
      unitPrice: BASE_AMOUNT_INR,
      rentalBasis: product.rentalBasis,
      securityDeposit: product.securityDeposit ?? null,
      prepBufferDays: product.prepBufferDays ?? 1,
      startDate,
      endDate,
      eventLocation: eventLocation.trim() || "<SITE_LOCATION>",
    });
    if (result.clamped && !result.added) {
      toast.info(`Maximum rental quantity (${result.maxAllowed}) is already in your cart.`);
    } else if (result.clamped) {
      toast.warning(`Added up to maximum rental quantity (${result.quantity}).`);
    } else {
      toast.success("Scheduled rental added to cart.");
    }
    onClose();
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px] overflow-y-auto"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="corner-card w-full max-w-md max-h-[90vh] overflow-y-auto rounded-md bg-white my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 bg-[#f2f7f4] border-b border-black/10 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#136c45]" />
            <h3 className="text-[16px] font-semibold">Schedule Rental &amp; Add to Cart</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full border border-black/10 bg-white inline-flex items-center justify-center cursor-pointer"
            aria-label="Close rental scheduler dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="p-5 space-y-4">
          <div className="flex items-center gap-3 pb-3 border-b border-black/[0.08]">
            <img
              src={product.imageUrl}
              alt={product.name}
              className="w-16 h-12 object-cover rounded border border-black/10"
            />
            <div className="min-w-0">
              <p className="text-[14px] font-semibold text-[#0b2e22] truncate">{product.name}</p>
              <p className="text-[12px] text-[#4c695b]">
                {product.sku} · ₹{BASE_AMOUNT_INR} per standard unit / {product.rentalBasis.toLowerCase()}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium mb-1">Start Date *</label>
              <input
                type="date"
                required
                min={today}
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">End Date *</label>
              <input
                type="date"
                required
                min={startDate || today}
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[12px] font-medium mb-1">Quantity *</label>
              <input
                type="number"
                required
                min={product.minRentalQty ?? 1}
                max={product.maxRentalQty ?? 10}
                value={quantity}
                onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                className="input-field"
              />
            </div>
            <div className="px-3 py-2 rounded-md bg-[#f2f7f4] border border-black/10 text-[12.5px]">
              <span className="text-[#4c695b]">Duration:</span> <strong>{durationDays}d</strong>
              {estimatedTotal !== null && (
                <p className="text-[11px] text-[#136c45] font-semibold">
                  Est. {formatCurrency(estimatedTotal)}
                </p>
              )}
            </div>
          </div>

          {/* Live Date-Window Availability Indicator */}
          {(checking || availResult || checkError) && (
            <div
              className={`px-3.5 py-2.5 rounded-md border text-[12.5px] flex items-center gap-2 ${
                checking
                  ? "bg-neutral-50 border-black/10 text-[#3d594c]"
                  : checkError
                  ? "bg-amber-50 border-amber-200 text-amber-900"
                  : availResult?.available
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-red-50 border-red-200 text-red-900"
              }`}
            >
              {checking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  <span>Checking fleet availability...</span>
                </>
              ) : checkError ? (
                <>
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Live check unavailable — you can still add to cart; dates are re-verified at checkout.
                  </span>
                </>
              ) : availResult?.available ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Available: <strong>{availResult.availableForWindow}</strong> unit(s) (incl.{" "}
                    {availResult.bufferDays}d buffer)
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    Conflict — only <strong>{availResult?.availableForWindow}</strong> available
                    for these dates
                  </span>
                </>
              )}
            </div>
          )}

          <div>
            <label className="block text-[12px] font-medium mb-1">
              Event / Use Location (editable in Cart)
            </label>
            <input
              type="text"
              value={eventLocation}
              onChange={(e) => setEventLocation(e.target.value)}
              className="input-field"
              placeholder="Facility, site, or venue (optional now)"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-black/10">
            <button type="button" onClick={onClose} className="btn-secondary !py-2">
              Cancel
            </button>
            <button
              type="submit"
              disabled={checking || (availResult !== null && !availResult.available)}
              className="btn-accent !py-2"
            >
              <ShoppingCart className="w-4 h-4" />
              Add Rental Item
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
