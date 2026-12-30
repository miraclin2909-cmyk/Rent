"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, Calendar, Minus, Plus, ShoppingBag, ShoppingCart, Trash2, X } from "lucide-react";
import {
  getItemEstimate,
  getRentalDurationDays,
  useCart,
} from "@/components/CartProvider";
import { formatCurrency } from "@/lib/format";

export function CartDrawer() {
  const {
    items,
    buyItems,
    rentItems,
    totalCount,
    drawerOpen,
    closeDrawer,
    updateItem,
    removeItem,
    clearCart,
  } = useCart();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") closeDrawer();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen, closeDrawer]);

  if (!mounted || !drawerOpen) return null;

  const buyTotal = buyItems.reduce((s, i) => s + (getItemEstimate(i) ?? 0), 0);
  const rentTotal = rentItems.reduce((s, i) => s + (getItemEstimate(i) ?? 0), 0);
  const depositTotal = rentItems.reduce((s, i) => s + (i.securityDeposit ?? 0) * i.quantity, 0);

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping Cart"
    >
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={closeDrawer}
      />

      {/* Drawer Panel */}
      <aside className="relative w-full max-w-md bg-white h-full border-l border-black/10 flex flex-col">
        <div className="px-5 py-4 bg-[#f2f7f4] border-b border-black/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingCart className="w-4 h-4 text-[#0b2e22]" />
            <h2 className="text-[16px] font-semibold text-[#0b2e22]">
              Your Cart ({totalCount})
            </h2>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            className="w-8 h-8 rounded-full bg-white border border-black/10 inline-flex items-center justify-center hover:border-black/30 cursor-pointer"
            aria-label="Close cart"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {items.length === 0 ? (
            <div className="py-16 text-center">
              <ShoppingCart className="w-10 h-10 text-[#7c9689] mx-auto mb-3" />
              <p className="text-[15px] font-semibold text-[#0b2e22]">Your cart is empty</p>
              <p className="text-[13px] text-[#4c695b] mt-1">
                Click <strong>Add to Cart</strong> on any product to choose dimensions and add it here.
              </p>
            </div>
          ) : (
            <>
              {buyItems.length > 0 && (
                <div>
                  <p className="text-[11px] uppercase tracking-[0.1em] font-semibold text-[#0b2e22] flex items-center gap-1.5 mb-2.5">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    Purchase Items ({buyItems.length})
                  </p>
                  <ul className="space-y-3">
                    {buyItems.map((item) => (
                      <li
                        key={item.key}
                        className="p-3 rounded-md border border-black/10 bg-[#f2f7f4] flex gap-3"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-16 h-14 object-cover rounded border border-black/10 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13px] font-semibold text-[#0b2e22] truncate">
                              {item.name}
                            </p>
                            <form
                              method="POST"
                              action="/api/cart/items/remove"
                              onSubmit={(e) => {
                                e.preventDefault();
                                removeItem(item.key);
                              }}
                            >
                              <input type="hidden" name="key" value={item.key} />
                              <input type="hidden" name="returnTo" value="/cart" />
                              <button
                                type="submit"
                                className="text-[#5b7669] hover:text-red-700 cursor-pointer"
                                aria-label="Remove item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          </div>
                          <p className="text-[11px] font-mono text-[#5b7669]">
                            {item.sku}
                            {item.customWidth && item.customHeight
                              ? ` · ${item.customWidth} × ${item.customHeight} ${item.measurementUnit || "ft"}`
                              : ""}
                          </p>
                          <div className="mt-2 flex items-center justify-between">
                            <div className="inline-flex items-center bg-white border border-black/15 rounded-full overflow-hidden">
                              <form
                                method="POST"
                                action="/api/cart/items/update"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  updateItem(item.key, { quantity: Math.max(1, item.quantity - 1) });
                                }}
                              >
                                <input type="hidden" name="key" value={item.key} />
                                <input type="hidden" name="quantity" value={Math.max(1, item.quantity - 1)} />
                                <input type="hidden" name="returnTo" value="/cart" />
                                <button
                                  type="submit"
                                  disabled={item.quantity <= 1}
                                  aria-label="Decrease quantity"
                                  className="px-2 py-1 hover:bg-black/5 cursor-pointer disabled:opacity-40"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                              </form>
                              <span className="px-2 text-[12px] font-semibold">{item.quantity}</span>
                              <form
                                method="POST"
                                action="/api/cart/items/update"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  updateItem(item.key, {
                                    quantity: item.maxStock
                                      ? Math.min(item.maxStock, item.quantity + 1)
                                      : item.quantity + 1,
                                  });
                                }}
                              >
                                <input type="hidden" name="key" value={item.key} />
                                <input
                                  type="hidden"
                                  name="quantity"
                                  value={
                                    item.maxStock
                                      ? Math.min(item.maxStock, item.quantity + 1)
                                      : item.quantity + 1
                                  }
                                />
                                <input type="hidden" name="returnTo" value="/cart" />
                                <button
                                  type="submit"
                                  disabled={item.maxStock !== undefined && item.quantity >= item.maxStock}
                                  aria-label="Increase quantity"
                                  className="px-2 py-1 hover:bg-black/5 cursor-pointer disabled:opacity-40"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </form>
                            </div>
                            <span className="text-[13px] font-semibold">
                              {formatCurrency(getItemEstimate(item))}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {rentItems.length > 0 && (
                <div>
                  <p className="text-[11px] uppercase tracking-[0.1em] font-semibold text-[#136c45] flex items-center gap-1.5 mb-2.5">
                    <Calendar className="w-3.5 h-3.5" />
                    Rental Items ({rentItems.length})
                  </p>
                  <ul className="space-y-3">
                    {rentItems.map((item) => (
                      <li
                        key={item.key}
                        className="p-3 rounded-md border border-[#5fd194]/50 bg-[#5fd194]/[0.08] flex gap-3"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-16 h-14 object-cover rounded border border-black/10 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[13px] font-semibold text-[#0b2e22] truncate">
                              {item.name}
                            </p>
                            <form
                              method="POST"
                              action="/api/cart/items/remove"
                              onSubmit={(e) => {
                                e.preventDefault();
                                removeItem(item.key);
                              }}
                            >
                              <input type="hidden" name="key" value={item.key} />
                              <input type="hidden" name="returnTo" value="/cart" />
                              <button
                                type="submit"
                                className="text-[#5b7669] hover:text-red-700 cursor-pointer"
                                aria-label="Remove rental item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          </div>
                          <p className="text-[11px] text-[#3d594c]">
                            {item.sku} · {getRentalDurationDays(item)}d ({item.startDate} → {item.endDate})
                          </p>
                          {item.customWidth && item.customHeight && (
                            <p className="text-[11px] font-mono font-semibold text-[#0e7a4d] mt-0.5">
                              Size: {item.customWidth} × {item.customHeight} {item.measurementUnit || "ft"}
                            </p>
                          )}
                          <div className="mt-2 flex items-center justify-between text-[12px]">
                            <div className="inline-flex items-center bg-white border border-black/15 rounded-full overflow-hidden">
                              <form
                                method="POST"
                                action="/api/cart/items/update"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  updateItem(item.key, {
                                    quantity: Math.max(item.minRentalQty ?? 1, item.quantity - 1),
                                  });
                                }}
                              >
                                <input type="hidden" name="key" value={item.key} />
                                <input
                                  type="hidden"
                                  name="quantity"
                                  value={Math.max(item.minRentalQty ?? 1, item.quantity - 1)}
                                />
                                <input type="hidden" name="returnTo" value="/cart" />
                                <button
                                  type="submit"
                                  disabled={item.quantity <= (item.minRentalQty ?? 1)}
                                  aria-label="Decrease rental quantity"
                                  className="px-2 py-1 hover:bg-black/5 cursor-pointer disabled:opacity-40"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                              </form>
                              <span className="px-2 text-[12px] font-semibold">{item.quantity}</span>
                              <form
                                method="POST"
                                action="/api/cart/items/update"
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  updateItem(item.key, {
                                    quantity: item.maxRentalQty
                                      ? Math.min(item.maxRentalQty, item.quantity + 1)
                                      : item.quantity + 1,
                                  });
                                }}
                              >
                                <input type="hidden" name="key" value={item.key} />
                                <input
                                  type="hidden"
                                  name="quantity"
                                  value={
                                    item.maxRentalQty
                                      ? Math.min(item.maxRentalQty, item.quantity + 1)
                                      : item.quantity + 1
                                  }
                                />
                                <input type="hidden" name="returnTo" value="/cart" />
                                <button
                                  type="submit"
                                  disabled={
                                    item.maxRentalQty !== undefined &&
                                    item.quantity >= item.maxRentalQty
                                  }
                                  aria-label="Increase rental quantity"
                                  className="px-2 py-1 hover:bg-black/5 cursor-pointer disabled:opacity-40"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </form>
                            </div>
                            <span className="font-semibold text-[#0b2e22]">
                              {formatCurrency(getItemEstimate(item))}
                            </span>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>

        {items.length > 0 && (
          <div className="p-5 bg-[#f2f7f4] border-t border-black/10 space-y-3">
            <div className="space-y-1 text-[13px]">
              {buyItems.length > 0 && (
                <div className="flex justify-between">
                  <span className="text-[#4c695b]">Purchase Est.</span>
                  <span className="font-medium">{formatCurrency(buyTotal)}</span>
                </div>
              )}
              {rentItems.length > 0 && (
                <>
                  <div className="flex justify-between">
                    <span className="text-[#4c695b]">Rental Est.</span>
                    <span className="font-medium">{formatCurrency(rentTotal)}</span>
                  </div>
                  {depositTotal > 0 && (
                    <div className="flex justify-between">
                      <span className="text-[#4c695b]">Deposits (Est.)</span>
                      <span className="font-medium">{formatCurrency(depositTotal)}</span>
                    </div>
                  )}
                </>
              )}
              <div className="flex justify-between pt-2 border-t border-black/10 text-[15px] font-bold">
                <span>Total (Est.)</span>
                <span>{formatCurrency(buyTotal + rentTotal + depositTotal)}</span>
              </div>
            </div>

            <Link
              href="/cart"
              onClick={closeDrawer}
              className="btn-accent w-full !py-2.5"
            >
              View Cart &amp; Checkout
              <ArrowRight className="w-4 h-4" />
            </Link>
            <div className="flex items-center justify-between text-[12px]">
              <button
                type="button"
                onClick={closeDrawer}
                className="text-[#3d594c] hover:text-[#0b2e22] underline cursor-pointer"
              >
                Continue browsing
              </button>
              <button
                type="button"
                onClick={clearCart}
                className="text-red-700 hover:underline cursor-pointer"
              >
                Clear cart
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>,
    document.body
  );
}
