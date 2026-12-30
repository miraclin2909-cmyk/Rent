"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ExternalLink, Loader2, Plus, Save, Star, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/AdminShell";
import { AdminDimensionsEditor } from "@/components/AdminDimensionsEditor";
import {
  DEFAULT_PRODUCT_DIMENSIONS,
  computeDailyRentalRateForSize,
  sanitizeDimensionConfig,
  type ProductDimensionConfig,
} from "@/lib/product-dimensions";

interface CategoryOption {
  id: string;
  name: string;
}

interface ImageItem {
  url: string;
  altText: string;
  isPrimary?: boolean;
}

interface FeatureItem {
  iconName?: string;
  title: string;
  description: string;
}

interface SpecItem {
  label: string;
  value: string;
}

export default function EditProductPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const productId = params?.id ?? "";

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [productSlug, setProductSlug] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    sku: "",
    name: "",
    shortDescription: "",
    description: "",
    categoryId: "",
    buyPrice: "",
    rentPrice: "",
    rentalBasis: "MONTHLY",
    minRentalQty: 1,
    maxRentalQty: 10,
    securityDeposit: "",
    prepBufferDays: 1,
    condition: "NEW",
    buyEnabled: true,
    rentEnabled: true,
    isFeatured: false,
    isActive: true,
    reorderThreshold: 2,
    rentalConditions: "",
    termsConditions: "",
  });

  const [images, setImages] = useState<ImageItem[]>([]);
  const [specs, setSpecs] = useState<SpecItem[]>([]);
  const [dimensionConfig, setDimensionConfig] = useState<ProductDimensionConfig>({
    allowCustom: DEFAULT_PRODUCT_DIMENSIONS.allowCustom,
    options: DEFAULT_PRODUCT_DIMENSIONS.options.map((o) => ({ ...o })),
  });

  useEffect(() => {
    if (!productId) return;
    let active = true;
    (async () => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [pRes, cRes] = await Promise.all([
          fetch(`/api/admin/products/${productId}`, {
            cache: "no-store",
            credentials: "include",
          }),
          fetch("/api/admin/categories", { cache: "no-store", credentials: "include" }),
        ]);

        if (pRes.status === 401 || pRes.status === 403) {
          window.location.assign(`/admin/login?next=/admin/products/${productId}/edit`);
          return;
        }
        if (!pRes.ok) {
          const err = await pRes.json().catch(() => ({}));
          if (active) setErrorMsg(err.error || "Product not found.");
          return;
        }

        const pData = await pRes.json();
        const prod = pData.product;
        const catList = cRes.ok ? (await cRes.json()).categories ?? [] : [];

        if (!active || !prod) return;
        setCategories(catList);
        setProductSlug(prod.slug || prod.id);
        setForm({
          sku: prod.sku || "",
          name: prod.name || "",
          shortDescription: prod.shortDescription || "",
          description: prod.description || "",
          categoryId: prod.categoryId || catList[0]?.id || "",
          buyPrice: prod.buyPrice !== null && prod.buyPrice !== undefined ? String(prod.buyPrice) : "",
          rentPrice:
            prod.rentPrice !== null && prod.rentPrice !== undefined ? String(prod.rentPrice) : "",
          rentalBasis: prod.rentalBasis || "MONTHLY",
          minRentalQty: Number(prod.minRentalQty) || 1,
          maxRentalQty: Number(prod.maxRentalQty) || 10,
          securityDeposit:
            prod.securityDeposit !== null && prod.securityDeposit !== undefined
              ? String(prod.securityDeposit)
              : "",
          prepBufferDays: Number(prod.prepBufferDays ?? 1),
          condition: prod.condition || "NEW",
          buyEnabled: Boolean(prod.buyEnabled),
          rentEnabled: Boolean(prod.rentEnabled),
          isFeatured: Boolean(prod.isFeatured),
          isActive: Boolean(prod.isActive),
          reorderThreshold: Number(prod.inventory?.reorderThreshold ?? 2),
          rentalConditions: prod.rentalConditions || "",
          termsConditions: prod.termsConditions || "",
        });
        setImages(
          Array.isArray(prod.images)
            ? prod.images.map((img: { url: string; altText?: string; isPrimary?: boolean }) => ({
                url: img.url,
                altText: img.altText || prod.name,
                isPrimary: Boolean(img.isPrimary),
              }))
            : []
        );
        setDimensionConfig(sanitizeDimensionConfig(prod.dimensionConfig));
        setSpecs(
          Array.isArray(prod.technicalSpecs)
            ? prod.technicalSpecs.map((s: { label?: string; value?: string }) => ({
                label: s.label || "",
                value: s.value || "",
              }))
            : []
        );
      } catch {
        if (active) setErrorMsg("Unable to load product details.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [productId]);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/upload", {
          method: "POST",
          credentials: "include",
          body: fd,
        });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || "Upload failed");
          continue;
        }
        setImages((prev) => [
          ...prev,
          { url: data.url, altText: form.name, isPrimary: prev.length === 0 },
        ]);
      }
      toast.success("Image(s) uploaded.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function makePrimary(idx: number) {
    setImages((prev) =>
      prev.map((img, i) => ({
        ...img,
        isPrimary: i === idx,
      }))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const normalizedImages = images.map((img, idx) => ({
        url: img.url,
        altText: img.altText || form.name,
        isPrimary: images.some((i) => i.isPrimary) ? Boolean(img.isPrimary) : idx === 0,
      }));

      const res = await fetch(`/api/admin/products/${productId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          sku: form.sku.trim(),
          name: form.name.trim(),
          shortDescription: form.shortDescription.trim(),
          description: form.description.trim(),
          categoryId: form.categoryId,
          buyPrice: form.buyPrice !== "" ? Number(form.buyPrice) : null,
          rentPrice: form.rentPrice !== "" ? Number(form.rentPrice) : null,
          rentalBasis: form.rentalBasis,
          minRentalQty: Number(form.minRentalQty),
          maxRentalQty: Number(form.maxRentalQty),
          securityDeposit: form.securityDeposit !== "" ? Number(form.securityDeposit) : null,
          prepBufferDays: Number(form.prepBufferDays),
          condition: form.condition,
          buyEnabled: form.buyEnabled,
          rentEnabled: form.rentEnabled,
          isFeatured: form.isFeatured,
          isActive: form.isActive,
          reorderThreshold: Number(form.reorderThreshold),
          rentalConditions: form.rentalConditions.trim(),
          termsConditions: form.termsConditions.trim(),
          images: normalizedImages,
          dimensionConfig,
          technicalSpecs: specs
            .filter((s) => s.label.trim() && s.value.trim())
            .map((s) => ({
              label: s.label.trim(),
              value: s.value.trim(),
            })),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Unable to save product changes.");
        return;
      }
      toast.success("Product updated — changes are now live on the Customer Portal.");
      router.push("/admin/products");
    } catch {
      toast.error("Network error while saving changes.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdminShell
      title="Edit Product Details"
      subtitle="Changes saved here update the Customer Portal immediately"
      actions={
        productSlug ? (
          <a
            href={`/products/${productSlug}?preview=1`}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary !py-2 !px-4 !text-[12.5px] no-underline"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View on Customer Portal
          </a>
        ) : undefined
      }
    >
      {loading ? (
        <div className="corner-card rounded-md bg-white p-12 text-center text-[#5b6878]">
          <Loader2 className="w-5 h-5 animate-spin inline-block mr-2" />
          Loading product details...
        </div>
      ) : errorMsg ? (
        <div className="corner-card rounded-md bg-white p-8 space-y-4">
          <p className="text-red-700 text-[14px] font-medium">{errorMsg}</p>
          <Link href="/admin/products" className="btn-secondary">
            Back to Products
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
          {/* Basic Information */}
          <div className="corner-card rounded-md bg-white p-6 space-y-4">
            <h2 className="text-[16px] font-semibold">Basic Information</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] font-medium mb-1">Product ID / SKU *</label>
                <input
                  type="text"
                  required
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Product Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="block text-[12px] font-medium mb-1">Short Description *</label>
              <input
                type="text"
                required
                value={form.shortDescription}
                onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium mb-1">Full Description *</label>
              <textarea
                rows={4}
                required
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="input-field"
              />
            </div>
          </div>

          {/* Pricing, Rental & Availability */}
          <div className="corner-card rounded-md bg-white p-6 space-y-4">
            <h2 className="text-[16px] font-semibold">Pricing, Rental &amp; Visibility</h2>
            <div className="flex flex-wrap gap-6 text-[13px] pb-2">
              {(
                [
                  ["buyEnabled", "Enable Purchase (Buy)"],
                  ["rentEnabled", "Enable Rental (Rent)"],
                  ["isFeatured", "Featured Product"],
                  ["isActive", "Active in Catalogue"],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form[key]}
                    onChange={(e) => setForm({ ...form, [key]: e.target.checked })}
                    className="w-4 h-4 accent-[#0b192c]"
                  />
                  {label}
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[12px] font-medium mb-1">Purchase Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.buyPrice}
                  onChange={(e) => setForm({ ...form, buyPrice: e.target.value })}
                  className="input-field"
                  placeholder="Leave blank for quote"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Rental Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.rentPrice}
                  onChange={(e) => setForm({ ...form, rentPrice: e.target.value })}
                  className="input-field"
                />
                {dimensionConfig.options.length > 0 && (
                  <p className="text-[11px] text-[#0e7a4d] mt-1">
                    Auto-updates when standard dimensions change.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Rental Basis</label>
                <select
                  value={form.rentalBasis}
                  onChange={(e) => setForm({ ...form, rentalBasis: e.target.value })}
                  className="input-field"
                >
                  <option value="DAILY">Daily</option>
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Security Deposit (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={form.securityDeposit}
                  onChange={(e) => setForm({ ...form, securityDeposit: e.target.value })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Product Condition</label>
                <select
                  value={form.condition}
                  onChange={(e) => setForm({ ...form, condition: e.target.value })}
                  className="input-field"
                >
                  <option value="NEW">New</option>
                  <option value="REFURBISHED">Refurbished</option>
                  <option value="USED">Used</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Prep Buffer (Days)</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  value={form.prepBufferDays}
                  onChange={(e) => setForm({ ...form, prepBufferDays: Number(e.target.value) })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Min Rental Qty</label>
                <input
                  type="number"
                  min={1}
                  value={form.minRentalQty}
                  onChange={(e) => setForm({ ...form, minRentalQty: Number(e.target.value) })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Max Rental Qty</label>
                <input
                  type="number"
                  min={1}
                  value={form.maxRentalQty}
                  onChange={(e) => setForm({ ...form, maxRentalQty: Number(e.target.value) })}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-[12px] font-medium mb-1">Low-Stock Alert Threshold</label>
                <input
                  type="number"
                  min={0}
                  value={form.reorderThreshold}
                  onChange={(e) => setForm({ ...form, reorderThreshold: Number(e.target.value) })}
                  className="input-field"
                />
              </div>
            </div>
            <p className="text-[12px] text-[#5b6878]">
              Note: To adjust total/available stock quantities with full audit trail, use{" "}
              <Link href="/admin/inventory" className="underline text-[#8a6526] font-medium">
                Inventory Management
              </Link>
              .
            </p>
          </div>

          {/* Product Images */}
          <div className="corner-card rounded-md bg-white p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold">Product Images ({images.length})</h2>
              <label className="btn-secondary !py-1.5 !px-3.5 !text-[12px] cursor-pointer">
                {uploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                Upload Images
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleImageUpload}
                />
              </label>
            </div>
            {images.length === 0 ? (
              <p className="text-[13px] text-[#5b6878]">No product images uploaded yet.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {images.map((img, i) => (
                  <div
                    key={`${img.url}-${i}`}
                    className={`relative rounded-md overflow-hidden border ${
                      img.isPrimary ? "border-[#8a6526] ring-2 ring-[#dfc18b]" : "border-black/10"
                    }`}
                  >
                    <img src={img.url} alt={img.altText || ""} className="w-full h-28 object-cover" />
                    <div className="p-2 flex items-center justify-between gap-1 bg-white">
                      <button
                        type="button"
                        onClick={() => makePrimary(i)}
                        className={`inline-flex items-center gap-1 text-[10.5px] font-semibold cursor-pointer ${
                          img.isPrimary ? "text-[#8a6526]" : "text-[#5b6878] hover:text-[#0b192c]"
                        }`}
                      >
                        <Star
                          className="w-3 h-3"
                          fill={img.isPrimary ? "currentColor" : "none"}
                        />
                        {img.isPrimary ? "Primary" : "Set Primary"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="p-1 rounded text-red-700 hover:bg-red-50 cursor-pointer"
                        aria-label="Remove image"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Screen Dimensions */}
          <AdminDimensionsEditor
            value={dimensionConfig}
            onChange={(next) => {
              setDimensionConfig(next);
              const first = next.options[0];
              if (first && first.width > 0 && first.height > 0) {
                const autoRent = computeDailyRentalRateForSize(first);
                setForm((prev) => ({
                  ...prev,
                  rentPrice: String(autoRent),
                  rentalBasis: "DAILY",
                }));
              }
            }}
          />

          {/* Technical Specs Builder */}
          <div className="corner-card rounded-md bg-white p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">Technical Specifications</h2>
              <button
                type="button"
                onClick={() => setSpecs((s) => [...s, { label: "", value: "" }])}
                className="btn-secondary !py-1 !px-3 !text-[12px]"
              >
                <Plus className="w-3.5 h-3.5" /> Add Spec
              </button>
            </div>
            {specs.length === 0 ? (
              <p className="text-[13px] text-[#5b6878]">No specifications added yet.</p>
            ) : (
              specs.map((s, idx) => (
                <div key={idx} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={s.label}
                    onChange={(e) => {
                      const next = [...specs];
                      next[idx] = { ...next[idx], label: e.target.value };
                      setSpecs(next);
                    }}
                    placeholder="Label"
                    className="input-field"
                  />
                  <input
                    type="text"
                    value={s.value}
                    onChange={(e) => {
                      const next = [...specs];
                      next[idx] = { ...next[idx], value: e.target.value };
                      setSpecs(next);
                    }}
                    placeholder="Value"
                    className="input-field"
                  />
                  <button
                    type="button"
                    onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                    className="px-2.5 py-2 rounded border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer shrink-0"
                    aria-label="Remove spec"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Conditions & Terms */}
          <div className="corner-card rounded-md bg-white p-6 space-y-4">
            <h2 className="text-[16px] font-semibold">Conditions &amp; Terms</h2>
            <div>
              <label className="block text-[12px] font-medium mb-1">Rental Conditions</label>
              <textarea
                rows={3}
                value={form.rentalConditions}
                onChange={(e) => setForm({ ...form, rentalConditions: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">
                Design Notes &amp; Terms and Conditions
              </label>
              <textarea
                rows={9}
                value={form.termsConditions}
                onChange={(e) => setForm({ ...form, termsConditions: e.target.value })}
                className="input-field font-mono text-[12.5px] leading-relaxed"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <Link href="/admin/products" className="btn-secondary">
              Cancel
            </Link>
            <button type="submit" disabled={submitting} className="btn-primary !px-8">
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Save Changes to Portal
            </button>
          </div>
        </form>
      )}
    </AdminShell>
  );
}
