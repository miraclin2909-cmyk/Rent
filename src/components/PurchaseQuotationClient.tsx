"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Clock, Loader2, ShoppingBag, ArrowLeft, AlertCircle, Ruler } from "lucide-react";
import { toast } from "sonner";
import { formatCurrency } from "@/lib/format";
import type { AuthUser } from "@/components/AuthProvider";

interface PurchaseProduct {
  id: string;
  slug: string;
  sku: string;
  name: string;
  shortDescription: string;
  categoryName: string;
  imageUrl: string;
  buyEnabled: boolean;
  buyPrice: number | null;
  availableQuantity: number;
  condition: string;
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function PurchaseQuotationClient({
  product,
  user,
  taxRatePercent,
}: {
  product: PurchaseProduct;
  user: AuthUser | null;
  taxRatePercent: number;
}) {
  const maxQty = Math.max(0, product.availableQuantity);
  const unitPrice = product.buyPrice ?? 0;

  const [qtyInput, setQtyInput] = useState("1");
  const [quantity, setQuantity] = useState(1);
  const [selectedDims, setSelectedDims] = useState<{
    width: number;
    height: number;
    unit: "ft" | "mm";
  } | null>(null);
  const [customerName, setCustomerName] = useState(user?.fullName ?? "");
  const [customerEmail, setCustomerEmail] = useState(user?.email ?? "");
  const [customerPhone, setCustomerPhone] = useState(user?.phone ?? "");
  const [companyName, setCompanyName] = useState(user?.companyName ?? "");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [pincode, setPincode] = useState("");
  const [customerNotes, setCustomerNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<{
    id: string;
    requestCode: string;
    estimatedTotal: number;
    quantity: number;
  } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const w = Number(sp.get("w"));
    const h = Number(sp.get("h"));
    const u = sp.get("unit") === "mm" ? "mm" : "ft";
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      setSelectedDims({ width: w, height: h, unit: u });
    }
  }, []);

  const subtotal = round2(unitPrice * quantity);
  const gstAmount = round2((subtotal * taxRatePercent) / 100);
  const finalPayable = round2(subtotal + gstAmount);

  function updateQty(raw: string) {
    setQtyInput(raw);
    if (raw === "") return;
    const parsed = Math.round(Number(raw));
    if (Number.isFinite(parsed) && parsed >= 1) {
      setQuantity(Math.min(maxQty || 1, parsed));
    }
  }

  function handleQtyBlur() {
    const parsed = Math.round(Number(qtyInput));
    const clamped =
      !Number.isFinite(parsed) || parsed < 1 ? 1 : Math.min(maxQty || 1, parsed);
    setQuantity(clamped);
    setQtyInput(String(clamped));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (!user) {
      window.location.assign(
        `/login?next=${encodeURIComponent(`/products/${product.slug}/purchase-quotation`)}`
      );
      return;
    }

    if (!product.buyEnabled || maxQty <= 0 || unitPrice <= 0) {
      setErrorMsg("This product is currently unavailable for purchase quotations.");
      return;
    }

    if (deliveryAddress.trim().length < 5) {
      setErrorMsg("Please enter a complete delivery address.");
      return;
    }
    if (!/^\d{6}$/.test(pincode.trim())) {
      setErrorMsg("Please enter a valid 6-digit pincode.");
      return;
    }

    setSubmitting(true);
    try {
      const dimsNote = selectedDims
        ? `Selected Dimensions: ${selectedDims.width} × ${selectedDims.height} ${selectedDims.unit}`
        : "";
      const combinedNotes = [dimsNote, customerNotes.trim()].filter(Boolean).join(" | ");
      const res = await fetch("/api/quotation-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          requestType: "PURCHASE",
          productId: product.id,
          quantity,
          deliveryAddress: deliveryAddress.trim(),
          pincode: pincode.trim(),
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          companyName: companyName.trim(),
          customerNotes: combinedNotes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Could not submit purchase quotation request.";
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      setSubmitted({
        id: data.quotation.id,
        requestCode: data.quotation.requestCode,
        estimatedTotal: data.quotation.estimatedTotal,
        quantity: data.quotation.quantity,
      });
      toast.success(`Purchase quotation request ${data.quotation.requestCode} submitted.`);
    } catch {
      const msg = "Network error while submitting purchase quotation request.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="max-w-[720px] mx-auto corner-card rounded-md bg-white p-8 sm:p-10 text-center space-y-5">
        <div className="w-14 h-14 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
          <Clock className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <p className="text-[12px] uppercase tracking-[0.12em] font-semibold text-[#136c45]">
            Request Submitted
          </p>
          <h1 className="text-[26px] font-semibold text-[#0b2e22]">
            Waiting for Admin Approval
          </h1>
          <p className="text-[14px] text-[#3d594c]">
            Your purchase quotation request for <strong>{product.name}</strong> (Qty{" "}
            {submitted.quantity}) has been sent to the administrator for review. Once the
            administrator accepts your request, you will receive a notification to view your
            quotation details and final payable amount.
          </p>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-5 py-2 text-[12.5px] font-semibold text-amber-900">
          <Clock className="w-4 h-4 text-amber-600" />
          Status: Pending Admin Review
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link href="/products" className="btn-primary no-underline">
            Browse Products
          </Link>
          <Link href="/my-quotations" className="btn-secondary no-underline">
            My Quotations
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1040px] mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href={`/products/${product.slug}`}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#136c45] hover:text-[#0b2e22] no-underline mb-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Product Details
          </Link>
          <h1 className="text-[28px] sm:text-[32px] font-semibold text-[#0b2e22]">
            Purchase Quotation
          </h1>
          <p className="text-[14px] text-[#3d594c] mt-0.5">
            Review your product pricing and submit a purchase quotation request. No security deposit
            applies to purchases.
          </p>
        </div>
      </div>

      {!product.buyEnabled || maxQty <= 0 ? (
        <div className="corner-card rounded-md bg-white p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-amber-600 mx-auto" />
          <h2 className="text-[18px] font-semibold text-[#0b2e22]">Purchase Unavailable</h2>
          <p className="text-[14px] text-[#3d594c]">
            {!product.buyEnabled
              ? "Purchase is currently disabled for this product."
              : "This product is currently out of stock for purchase."}
          </p>
          <Link href={`/products/${product.slug}`} className="btn-secondary no-underline inline-flex">
            Back to Product
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: Product Summary & Dynamic Price Breakdown */}
          <div className="lg:col-span-5 space-y-5">
            <div className="corner-card rounded-md bg-white overflow-hidden">
              <div className="aspect-[16/10] bg-[#f2f7f4] border-b border-black/10 overflow-hidden">
                <img
                  src={product.imageUrl}
                  alt={product.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-5 space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-wider font-semibold">
                  <span className="font-mono text-[#5b7669]">{product.sku}</span>
                </div>
                <h2 className="text-[19px] font-semibold text-[#0b2e22]">{product.name}</h2>
                <p className="text-[13px] text-[#3d594c] leading-relaxed">
                  {product.shortDescription}
                </p>
                <div className="pt-2 flex flex-wrap gap-2 text-[12px]">
                  {selectedDims && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#07291d] text-[#a0cb3a] font-mono font-semibold">
                      <Ruler className="w-3 h-3" />
                      {selectedDims.width} × {selectedDims.height} {selectedDims.unit}
                    </span>
                  )}
                  <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                    Available: {maxQty} unit(s)
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[#f2f7f4] border border-black/10 text-[#1d3c30]">
                    Condition: {product.condition}
                  </span>
                </div>
              </div>
            </div>

            <div className="corner-card rounded-md bg-white p-5 space-y-3">
              <h3 className="text-[15px] font-semibold text-[#0b2e22]">
                Purchase Quotation Summary
              </h3>
              <dl className="divide-y divide-black/[0.06] text-[13.5px]">
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Unit Purchase Price</dt>
                  <dd className="font-semibold text-[#0b2e22]">{formatCurrency(unitPrice)}</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Quantity</dt>
                  <dd className="font-semibold text-[#0b2e22]">{quantity}</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">Subtotal</dt>
                  <dd className="font-semibold text-[#0b2e22]">{formatCurrency(subtotal)}</dd>
                </div>
                <div className="py-2 flex justify-between">
                  <dt className="text-[#3d594c]">GST ({taxRatePercent}%)</dt>
                  <dd className="font-semibold text-[#0b2e22]">{formatCurrency(gstAmount)}</dd>
                </div>
                <div className="pt-3 flex justify-between items-center text-[16px] font-bold text-[#0b2e22]">
                  <dt>Final Payable Amount</dt>
                  <dd className="text-[#0e7a4d]">{formatCurrency(finalPayable)}</dd>
                </div>
              </dl>
              <p className="text-[11.5px] text-[#4c695b] bg-[#f2f7f4] rounded px-3 py-2 border border-black/[0.06]">
                No security deposit applies to purchase quotations. Final pricing will be confirmed
                by the administrator.
              </p>
            </div>
          </div>

          {/* RIGHT: Quotation Request Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 corner-card rounded-md bg-white p-6 sm:p-7 space-y-5"
          >
            <div className="flex items-center gap-2 border-b border-black/10 pb-3.5">
              <ShoppingBag className="w-5 h-5 text-[#136c45]" />
              <h2 className="text-[17px] font-semibold text-[#0b2e22]">
                Review &amp; Submit Purchase Quotation
              </h2>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {!user && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-[13px] text-amber-950 flex flex-wrap items-center justify-between gap-3">
                <span>Please sign in to submit this purchase quotation request.</span>
                <Link
                  href={`/login?next=${encodeURIComponent(
                    `/products/${product.slug}/purchase-quotation`
                  )}`}
                  className="btn-primary !py-2 !px-4 !text-[12.5px] no-underline"
                >
                  Sign In to Continue
                </Link>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pq-qty" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Quantity * (max {maxQty})
                </label>
                <input
                  id="pq-qty"
                  type="number"
                  min={1}
                  max={maxQty}
                  step={1}
                  required
                  value={qtyInput}
                  onChange={(e) => updateQty(e.target.value)}
                  onBlur={handleQtyBlur}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Unit Purchase Price
                </label>
                <input
                  type="text"
                  readOnly
                  value={formatCurrency(unitPrice)}
                  className="input-field bg-[#f2f7f4] text-[#0b2e22] font-semibold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="pq-name" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Full Name *
                </label>
                <input
                  id="pq-name"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="pq-email" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Email Address *
                </label>
                <input
                  id="pq-email"
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label htmlFor="pq-phone" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Phone Number
                </label>
                <input
                  id="pq-phone"
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="input-field"
                  placeholder="+91 ..."
                />
              </div>
              <div>
                <label htmlFor="pq-company" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Company Name
                </label>
                <input
                  id="pq-company"
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="input-field"
                  placeholder="Optional"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="pq-address" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Delivery Address *
                </label>
                <input
                  id="pq-address"
                  type="text"
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className="input-field"
                  placeholder="Street address / building / city / state"
                />
              </div>
              <div>
                <label htmlFor="pq-pincode" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                  Pincode *
                </label>
                <input
                  id="pq-pincode"
                  type="text"
                  required
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  title="Please enter a valid 6-digit pincode"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  className="input-field"
                  placeholder="6-digit pincode"
                />
              </div>
            </div>

            <div>
              <label htmlFor="pq-notes" className="block text-[12px] font-semibold text-[#1d3c30] mb-1">
                Additional Requirements / Notes
              </label>
              <textarea
                id="pq-notes"
                rows={3}
                value={customerNotes}
                onChange={(e) => setCustomerNotes(e.target.value)}
                className="input-field"
                placeholder="Delivery preferences, timelines, or special requests..."
              />
            </div>

            <button
              type="submit"
              disabled={submitting || !user}
              className="btn-primary w-full !py-3 !text-[15px]"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
              Submit Purchase Quotation Request
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
