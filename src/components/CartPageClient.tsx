"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Calendar,
  FileText,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DocumentDownloadButton } from "@/components/DocumentDownloadButton";
import { useAuth } from "@/components/AuthProvider";
import {
  getItemEstimate,
  getRentalDurationDays,
  useCart,
} from "@/components/CartProvider";
import { BookingConfirmationModal } from "@/components/BookingConfirmationModal";
import { formatCurrency } from "@/lib/format";
import { computeQuotationEstimate } from "@/lib/quotation-calc";

export function CartPageClient({
  initialUser = null,
  cartError,
  initialSubmittedCodes,
  taxRatePercent = 18,
}: {
  initialItems?: import("@/components/CartProvider").CartItem[];
  initialUser?: import("@/components/AuthProvider").AuthUser | null;
  cartError?: string;
  initialSubmittedCodes?: string[];
  taxRatePercent?: number;
}) {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const activeUser = user ?? initialUser;
  const {
    items,
    buyItems,
    rentItems,
    updateItem,
    removeItem,
    clearCart,
  } = useCart();

  const [submitting, setSubmitting] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    requestCodes: string[];
    message: string;
  } | null>(
    initialSubmittedCodes && initialSubmittedCodes.length > 0
      ? {
          requestCodes: initialSubmittedCodes,
          message: "Your purchase will be verified and notify you soon.",
        }
      : null
  );

  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const [form, setForm] = useState({
    customerName: initialUser?.fullName || "",
    customerEmail: initialUser?.email || "",
    customerPhone: initialUser?.phone || "",
    deliveryAddress: "",
    city: "",
    state: "",
    postalCode: "",
    notes: "",
  });

  useEffect(() => {
    if (activeUser) {
      setForm((prev) => ({
        ...prev,
        customerName: prev.customerName || activeUser.fullName || "",
        customerEmail: prev.customerEmail || activeUser.email || "",
        customerPhone: prev.customerPhone || activeUser.phone || "",
      }));
    }
  }, [activeUser]);

  const todayStr = new Date().toISOString().split("T")[0];

  const buyEstimate = useMemo(
    () => buyItems.reduce((sum, item) => sum + (getItemEstimate(item) ?? 0), 0),
    [buyItems]
  );
  const rentEstimate = useMemo(
    () => rentItems.reduce((sum, item) => sum + (getItemEstimate(item) ?? 0), 0),
    [rentItems]
  );
  const depositEstimate = useMemo(
    () =>
      rentItems.reduce(
        (sum, item) => sum + (item.securityDeposit ?? 0) * item.quantity,
        0
      ),
    [rentItems]
  );

  const cartQuotation = useMemo(
    () =>
      computeQuotationEstimate(
        items.map((item) => ({
          mode: item.mode,
          sku: item.sku,
          name: item.name,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          rentalBasis: item.rentalBasis,
          durationDays: item.mode === "RENT" ? Math.max(1, getRentalDurationDays(item)) : 1,
          startDate: item.startDate,
          endDate: item.endDate,
          securityDeposit: item.securityDeposit,
        })),
        taxRatePercent
      ),
    [items, taxRatePercent]
  );

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!activeUser) {
      router.push("/login?next=/cart");
      return;
    }
    if (items.length === 0) {
      toast.error("Your cart is empty.");
      return;
    }

    for (const ri of rentItems) {
      if (!ri.startDate || !ri.endDate || getRentalDurationDays(ri) <= 0) {
        toast.error(`Please select valid rental dates for ${ri.sku}.`);
        return;
      }
      if (ri.startDate < todayStr) {
        toast.error(`Rental start date for ${ri.sku} cannot be in the past.`);
        return;
      }
      if (!ri.eventLocation || ri.eventLocation.trim().length < 2) {
        toast.error(`Please provide event / use location for ${ri.sku}.`);
        return;
      }
    }

    if (!/^\d{6}$/.test(form.postalCode.trim())) {
      toast.error("Please enter a valid 6-digit pincode.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          ...form,
          idempotencyKey,
          buyItems: buyItems.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
          })),
          rentItems: rentItems.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            startDate: i.startDate,
            endDate: i.endDate,
            eventLocation: i.eventLocation,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to submit cart checkout.");
        return;
      }

      clearCart();
      await refresh();
      setConfirmState({
        requestCodes: data.requestCodes ?? [],
        message: data.message,
      });
    } catch {
      toast.error("Network error while submitting cart requests.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[12px] uppercase tracking-[0.14em] text-[#136c45] font-semibold mb-1.5">
              Unified Purchase &amp; Rental Cart
            </p>
            <h1 className="text-[32px] font-semibold text-[#0b2e22]">Your Cart</h1>
          </div>
          {items.length > 0 && (
            <form
              method="POST"
              action="/api/cart/clear"
              onSubmit={(e) => {
                e.preventDefault();
                clearCart();
              }}
              className="self-start"
            >
              <input type="hidden" name="returnTo" value="/cart" />
              <button
                type="submit"
                className="btn-secondary !py-2 !text-[12px]"
              >
                Clear Cart
              </button>
            </form>
          )}
        </div>

        {cartError && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
          >
            {cartError}
          </div>
        )}

        {items.length === 0 ? (
          <div className="corner-card rounded-md bg-white p-14 text-center">
            <ShoppingCart className="w-10 h-10 text-[#6c8779] mx-auto mb-3" />
            <h2 className="text-[19px] font-semibold text-[#0b2e22]">Your cart is empty</h2>
            <p className="text-[14px] text-[#3d594c] mt-1 mb-6">
              Add purchase or rental items from the catalogue to submit a verification request.
            </p>
            <Link href="/products" className="btn-primary">
              Explore Products
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
            {/* LEFT: Cart Items separated by Buy & Rent */}
            <div className="xl:col-span-7 space-y-6">
              {/* BUY ITEMS */}
              {buyItems.length > 0 && (
                <section className="corner-card rounded-md bg-white overflow-hidden">
                  <div className="px-5 py-4 bg-[#f2f7f4] border-b border-black/10 flex items-center justify-between">
                    <h2 className="text-[16px] font-semibold flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-[#0b2e22]" />
                      Purchase Items (Buy)
                    </h2>
                    <span className="text-[12px] text-[#4c695b]">
                      {buyItems.length} item(s)
                    </span>
                  </div>
                  <ul className="divide-y divide-black/[0.08]">
                    {buyItems.map((item) => {
                      const est = getItemEstimate(item);
                      return (
                        <li key={item.key} className="p-5 flex flex-col sm:flex-row gap-4">
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-24 h-20 object-cover rounded border border-black/10 shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-[11px] font-mono text-[#5b7669]">{item.sku}</p>
                                <Link
                                  href={`/products/${item.slug}`}
                                  className="text-[15px] font-semibold text-[#0b2e22] hover:text-[#136c45]"
                                >
                                  {item.name}
                                </Link>
                                {item.customWidth && item.customHeight && (
                                  <p className="mt-1 inline-flex items-center rounded-full bg-[#07291d] text-[#a0cb3a] px-2.5 py-0.5 text-[11px] font-mono font-semibold">
                                    Size: {item.customWidth} × {item.customHeight} {item.measurementUnit || "ft"}
                                  </p>
                                )}
                              </div>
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
                                  className="text-[#5b7669] hover:text-red-700 cursor-pointer p-1"
                                  aria-label="Remove item"
                                  title="Remove item"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </form>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <div className="inline-flex items-center border border-black/15 rounded-full overflow-hidden bg-white">
                                <form
                                  method="POST"
                                  action="/api/cart/items/update"
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    updateItem(item.key, {
                                      quantity: Math.max(1, item.quantity - 1),
                                    });
                                  }}
                                >
                                  <input type="hidden" name="key" value={item.key} />
                                  <input
                                    type="hidden"
                                    name="quantity"
                                    value={Math.max(1, item.quantity - 1)}
                                  />
                                  <input type="hidden" name="returnTo" value="/cart" />
                                  <button
                                    type="submit"
                                    disabled={item.quantity <= 1}
                                    className="px-3 py-1.5 hover:bg-black/5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                    aria-label="Decrease quantity"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                </form>
                                <span className="px-3 text-[13px] font-semibold">
                                  {item.quantity}
                                </span>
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
                                    disabled={
                                      item.maxStock !== undefined && item.quantity >= item.maxStock
                                    }
                                    className="px-3 py-1.5 hover:bg-black/5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                    aria-label="Increase quantity"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </form>
                              </div>
                              <p className="text-[14px] font-semibold text-[#0b2e22]">
                                {est !== null ? formatCurrency(est) : "Price on Quote"}
                              </p>
                            </div>
                            {item.maxStock !== undefined && (
                              <p className="text-[11px] text-[#5b7669]">
                                Available stock: {item.maxStock}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {/* RENT ITEMS */}
              {rentItems.length > 0 && (
                <section className="corner-card rounded-md bg-white overflow-hidden">
                  <div className="px-5 py-4 bg-[#f2f7f4] border-b border-black/10 flex items-center justify-between">
                    <h2 className="text-[16px] font-semibold flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#136c45]" />
                      Rental Items (Rent)
                    </h2>
                    <span className="text-[12px] text-[#4c695b]">
                      {rentItems.length} item(s)
                    </span>
                  </div>
                  <ul className="divide-y divide-black/[0.08]">
                    {rentItems.map((item) => {
                      const days = getRentalDurationDays(item);
                      const est = getItemEstimate(item);
                      const minQ = item.minRentalQty ?? 1;
                      const maxQ = item.maxRentalQty ?? 10;
                      return (
                        <li key={item.key} className="p-5 flex flex-col sm:flex-row gap-4">
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-24 h-20 object-cover rounded border border-black/10 shrink-0"
                          />
                          <div className="flex-1 min-w-0 space-y-3">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-[11px] font-mono text-[#5b7669]">
                                  {item.sku} · {item.rentalBasis}
                                </p>
                                <Link
                                  href={`/products/${item.slug}`}
                                  className="text-[15px] font-semibold text-[#0b2e22] hover:text-[#136c45]"
                                >
                                  {item.name}
                                </Link>
                                {item.customWidth && item.customHeight && (
                                  <p className="mt-1 inline-flex items-center rounded-full bg-[#07291d] text-[#a0cb3a] px-2.5 py-0.5 text-[11px] font-mono font-semibold">
                                    Size: {item.customWidth} × {item.customHeight} {item.measurementUnit || "ft"}
                                  </p>
                                )}
                              </div>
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
                                  className="text-[#5b7669] hover:text-red-700 cursor-pointer p-1"
                                  aria-label="Remove rental item"
                                  title="Remove rental item"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </form>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                              <div>
                                <label className="block text-[11px] text-[#4c695b] mb-1">
                                  Start Date
                                </label>
                                <input
                                  type="date"
                                  min={todayStr}
                                  value={item.startDate || ""}
                                  onChange={(e) =>
                                    updateItem(item.key, { startDate: e.target.value })
                                  }
                                  className="input-field !py-1.5 !text-[12px]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-[#4c695b] mb-1">
                                  End Date
                                </label>
                                <input
                                  type="date"
                                  min={item.startDate || todayStr}
                                  value={item.endDate || ""}
                                  onChange={(e) =>
                                    updateItem(item.key, { endDate: e.target.value })
                                  }
                                  className="input-field !py-1.5 !text-[12px]"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-[#4c695b] mb-1">
                                  Quantity
                                </label>
                                <div className="inline-flex items-center border border-black/15 rounded-full overflow-hidden bg-white h-[34px]">
                                  <form
                                    method="POST"
                                    action="/api/cart/items/update"
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      updateItem(item.key, {
                                        quantity: Math.max(minQ, item.quantity - 1),
                                      });
                                    }}
                                  >
                                    <input type="hidden" name="key" value={item.key} />
                                    <input
                                      type="hidden"
                                      name="quantity"
                                      value={Math.max(minQ, item.quantity - 1)}
                                    />
                                    <input type="hidden" name="returnTo" value="/cart" />
                                    <button
                                      type="submit"
                                      disabled={item.quantity <= minQ}
                                      className="px-2.5 py-1.5 hover:bg-black/5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                      aria-label="Decrease rental quantity"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>
                                  </form>
                                  <span className="px-3 text-[13px] font-semibold">
                                    {item.quantity}
                                  </span>
                                  <form
                                    method="POST"
                                    action="/api/cart/items/update"
                                    onSubmit={(e) => {
                                      e.preventDefault();
                                      updateItem(item.key, {
                                        quantity: Math.min(maxQ, item.quantity + 1),
                                      });
                                    }}
                                  >
                                    <input type="hidden" name="key" value={item.key} />
                                    <input
                                      type="hidden"
                                      name="quantity"
                                      value={Math.min(maxQ, item.quantity + 1)}
                                    />
                                    <input type="hidden" name="returnTo" value="/cart" />
                                    <button
                                      type="submit"
                                      disabled={item.quantity >= maxQ}
                                      className="px-2.5 py-1.5 hover:bg-black/5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                      aria-label="Increase rental quantity"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </form>
                                </div>
                              </div>
                            </div>

                            <input
                              type="text"
                              value={item.eventLocation || ""}
                              onChange={(e) =>
                                updateItem(item.key, { eventLocation: e.target.value })
                              }
                              placeholder="Event / use location *"
                              className="input-field !py-1.5 !text-[12px]"
                            />

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#3d594c]">
                              <span>
                                Duration: <strong>{days > 0 ? `${days}d` : "Select dates"}</strong>
                                {item.securityDeposit
                                  ? ` · Deposit: ${formatCurrency(
                                      item.securityDeposit * item.quantity
                                    )}`
                                  : ""}
                              </span>
                              <span className="text-[14px] font-semibold text-[#0b2e22]">
                                {est !== null ? formatCurrency(est) : "Quote"}
                              </span>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>

            {/* RIGHT: Pre-Order Quotation & Checkout Form */}
            <aside className="xl:col-span-5 corner-card rounded-md bg-white p-6 space-y-5">
              <div>
                <h2 className="text-[18px] font-semibold text-[#0b2e22] flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#136c45]" />
                  Quotation Before Order &amp; Checkout
                </h2>
                <p className="text-[12px] text-[#4c695b] mt-0.5">
                  Review your estimated quotation below before submitting. No payment is taken now.
                </p>
              </div>

              <dl className="divide-y divide-black/[0.06] text-[13.5px]">
                {buyItems.length > 0 && (
                  <div className="py-2 flex justify-between">
                    <dt className="text-[#3d594c]">Purchase Subtotal (Est.)</dt>
                    <dd className="font-semibold">{formatCurrency(buyEstimate)}</dd>
                  </div>
                )}
                {rentItems.length > 0 && (
                  <>
                    <div className="py-2 flex justify-between">
                      <dt className="text-[#3d594c]">Rental Subtotal (Est.)</dt>
                      <dd className="font-semibold">{formatCurrency(rentEstimate)}</dd>
                    </div>
                  </>
                )}
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">
                    Estimated Tax / GST ({cartQuotation.taxRatePercent}%)
                  </dt>
                  <dd className="font-semibold">{formatCurrency(cartQuotation.taxAmount)}</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Delivery Charge</dt>
                  <dd className="text-[#4c695b]">Quoted on approval</dd>
                </div>
                {depositEstimate > 0 && (
                  <div className="py-2 flex justify-between">
                    <dt className="text-[#3d594c]">Security Deposits (Refundable)</dt>
                    <dd className="font-semibold">{formatCurrency(depositEstimate)}</dd>
                  </div>
                )}
                <div className="py-3 flex justify-between text-[16px] font-bold text-[#0b2e22]">
                  <dt>Estimated Total Payable</dt>
                  <dd>{formatCurrency(cartQuotation.estimatedTotal)}</dd>
                </div>
              </dl>

              {rentItems.length > 0 && (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[12px] text-emerald-900">
                  <strong>Payment Term (after approval):</strong> Full Payment (100%) via UPI, Net
                  Banking, Debit/Credit Card, or Manual Bank Transfer.
                </div>
              )}

              <p className="text-[11.5px] text-[#4c695b] bg-[#f2f7f4] border border-black/10 rounded-md px-3 py-2">
                Submit your request first. Once the administrator sends your official quotation, you
                can preview and download it from Notifications or My Bookings.
              </p>

              {!activeUser ? (
                <div className="p-4 rounded-md bg-[#f2f7f4] border border-black/10 space-y-3 text-[13px]">
                  <p className="text-[#2b4b3d]">
                    Please sign in or register to submit your Buy &amp; Rent cart requests. Your
                    cart will be preserved.
                  </p>
                  <a href="/login?next=/cart" className="btn-primary w-full no-underline">
                    Sign In to Checkout
                  </a>
                </div>
              ) : (
                <form
                  method="POST"
                  action="/api/bookings/checkout"
                  onSubmit={handleCheckout}
                  className="space-y-3 pt-2 border-t border-black/10"
                >
                  <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      name="customerName"
                      type="text"
                      required
                      placeholder="Customer Name *"
                      value={form.customerName}
                      onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                      className="input-field"
                    />
                    <input
                      name="customerPhone"
                      type="tel"
                      required
                      placeholder="Phone Number *"
                      value={form.customerPhone}
                      onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                      className="input-field"
                    />
                  </div>
                  <input
                    name="customerEmail"
                    type="email"
                    required
                    placeholder="Email Address *"
                    value={form.customerEmail}
                    onChange={(e) => setForm({ ...form, customerEmail: e.target.value })}
                    className="input-field"
                  />
                  <input
                    name="deliveryAddress"
                    type="text"
                    required
                    placeholder="Delivery Address *"
                    value={form.deliveryAddress}
                    onChange={(e) => setForm({ ...form, deliveryAddress: e.target.value })}
                    className="input-field"
                  />
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      name="city"
                      type="text"
                      required
                      placeholder="City *"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      className="input-field"
                    />
                    <input
                      name="state"
                      type="text"
                      required
                      placeholder="State *"
                      value={form.state}
                      onChange={(e) => setForm({ ...form, state: e.target.value })}
                      className="input-field"
                    />
                    <input
                      name="postalCode"
                      type="text"
                      required
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      title="Please enter a valid 6-digit pincode"
                      placeholder="Pincode *"
                      value={form.postalCode}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          postalCode: e.target.value.replace(/\D/g, "").slice(0, 6),
                        })
                      }
                      className="input-field"
                    />
                  </div>
                  <textarea
                    name="notes"
                    rows={2}
                    placeholder="Additional notes (optional)"
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="input-field"
                  />

                  <button type="submit" disabled={submitting} className="btn-accent w-full !py-3">
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    Submit Cart Request
                    {buyItems.length > 0 && rentItems.length > 0 ? "s" : ""}
                  </button>
                </form>
              )}
            </aside>
          </div>
        )}
      </main>
      <Footer />

      {confirmState && (
        <BookingConfirmationModal
          open={true}
          requestCode={confirmState.requestCodes.join(", ")}
          message={confirmState.message}
          closeHref="/my-bookings"
          onClose={() => {
            setConfirmState(null);
          }}
        />
      )}
    </div>
  );
}
