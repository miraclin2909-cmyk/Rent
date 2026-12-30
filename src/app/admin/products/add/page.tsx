"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/AdminShell";
import { AdminDimensionsEditor } from "@/components/AdminDimensionsEditor";
import {
  DEFAULT_PRODUCT_DIMENSIONS,
  computeDailyRentalRateForSize,
  type ProductDimensionConfig,
} from "@/lib/product-dimensions";
import { TERMS_AND_CONDITIONS_TEXT, TERMS_AND_CONDITIONS_TITLE } from "@/lib/terms";

interface CategoryOption {
  id: string;
  name: string;
}

export default function AddProductPage() {
  const router = useRouter();
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    sku: "",
    name: "<PRODUCT_NAME>",
    shortDescription: "<PRODUCT_DESCRIPTION>",
    description: "<PRODUCT_DESCRIPTION>",
    categoryId: "",
    buyPrice: "45000",
    rentPrice: "1800",
    rentalBasis: "DAILY",
    minRentalQty: 1,
    maxRentalQty: 10,
    securityDeposit: "5000",
    prepBufferDays: 1,
    condition: "NEW",
    buyEnabled: true,
    rentEnabled: true,
    isFeatured: false,
    isActive: true,
    totalStock: 5,
    reorderThreshold: 2,
    rentalConditions: "Configurable rental conditions.",
    termsConditions: TERMS_AND_CONDITIONS_TEXT,
  });

  const [images, setImages] = useState<Array<{ url: string; altText: string }>>([]);
  const [specs, setSpecs] = useState<Array<{ label: string; value: string }>>([
    { label: "Specification 01", value: "<FEATURES>" },
  ]);
  const [dimensionConfig, setDimensionConfig] = useState<ProductDimensionConfig>({
    allowCustom: DEFAULT_PRODUCT_DIMENSIONS.allowCustom,
    options: DEFAULT_PRODUCT_DIMENSIONS.options.map((o) => ({ ...o })),
  });

  useEffect(() => {
    (async () => {
      const res = await fetch("/api/admin/categories");
      if (res.ok) {
        const list = (await res.json()).categories ?? [];
        setCategories(list);
        if (list[0]) setForm((p) => ({ ...p, categoryId: list[0].id }));
      }
    })();
  }, []);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch("/api/upload", { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) {
          toast.error(data.error || "Upload failed");
          continue;
        }
        setImages((prev) => [...prev, { url: data.url, altText: form.name }]);
      }
      toast.success("Image(s) uploaded.");
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          buyPrice: form.buyPrice ? Number(form.buyPrice) : null,
          rentPrice: form.rentPrice ? Number(form.rentPrice) : null,
          securityDeposit: form.securityDeposit ? Number(form.securityDeposit) : null,
          totalStock: Number(form.totalStock),
          minRentalQty: Number(form.minRentalQty),
          maxRentalQty: Number(form.maxRentalQty),
          prepBufferDays: Number(form.prepBufferDays),
          reorderThreshold: Number(form.reorderThreshold),
          images: images.map((img, i) => ({ ...img, isPrimary: i === 0 })),
          technicalSpecs: specs.filter((s) => s.label.trim()),
          dimensionConfig,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to create product.");
        return;
      }
      toast.success("Product created successfully.");
      router.push("/admin/products");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AdminShell
      title="Add Product"
      subtitle="Create a new product entry with images, dimensions, pricing, and stock"
    >
      <form onSubmit={handleSubmit} className="space-y-6 max-w-4xl">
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
                placeholder="PRD-007"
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
              rows={3}
              required
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="input-field"
            />
          </div>
        </div>

        {/* Pricing & Inventory */}
        <div className="corner-card rounded-md bg-white p-6 space-y-4">
          <h2 className="text-[16px] font-semibold">Pricing, Rental &amp; Stock Configuration</h2>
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
              <label className="block text-[12px] font-medium mb-1">Purchase Price</label>
              <input
                type="number"
                min={0}
                value={form.buyPrice}
                onChange={(e) => setForm({ ...form, buyPrice: e.target.value })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Rental Price</label>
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
              <label className="block text-[12px] font-medium mb-1">Initial Total Stock *</label>
              <input
                type="number"
                min={0}
                required
                value={form.totalStock}
                onChange={(e) => setForm({ ...form, totalStock: Number(e.target.value) })}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-[12px] font-medium mb-1">Security Deposit</label>
              <input
                type="number"
                min={0}
                value={form.securityDeposit}
                onChange={(e) => setForm({ ...form, securityDeposit: e.target.value })}
                className="input-field"
              />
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
          </div>
        </div>

        {/* Multi-image upload */}
        <div className="corner-card rounded-md bg-white p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-[16px] font-semibold">Product Images</h2>
            <label className="btn-secondary !py-1.5 !px-3.5 !text-[12px] cursor-pointer">
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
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
            <p className="text-[13px] text-[#5c6e82]">
              No images uploaded yet. A default placeholder studio image will be assigned if left empty.
            </p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
              {images.map((img, i) => (
                <div key={i} className="relative rounded overflow-hidden border border-black/10">
                  <img src={img.url} alt="" className="w-full h-24 object-cover" />
                  <button
                    type="button"
                    onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                    className="absolute top-1 right-1 p-1 rounded bg-white/90 text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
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
              onClick={() => setSpecs((s) => [...s, { label: "", value: "<FEATURES>" }])}
              className="btn-secondary !py-1 !px-3 !text-[12px]"
            >
              <Plus className="w-3.5 h-3.5" /> Add Spec
            </button>
          </div>
          {specs.map((s, idx) => (
            <div key={idx} className="flex gap-2">
              <input
                type="text"
                value={s.label}
                onChange={(e) => {
                  const next = [...specs];
                  next[idx].label = e.target.value;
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
                  next[idx].value = e.target.value;
                  setSpecs(next);
                }}
                placeholder="<FEATURES>"
                className="input-field"
              />
              <button
                type="button"
                onClick={() => setSpecs((prev) => prev.filter((_, i) => i !== idx))}
                className="px-2 text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <div className="corner-card rounded-md p-6 bg-white space-y-4">
          <h2 className="text-[16px] font-semibold text-[#0b192c]">
            Conditions &amp; {TERMS_AND_CONDITIONS_TITLE}
          </h2>
          <div>
            <label className="block text-[12px] font-medium mb-1">Rental Conditions</label>
            <textarea
              rows={2}
              value={form.rentalConditions}
              onChange={(e) => setForm({ ...form, rentalConditions: e.target.value })}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-[12px] font-medium mb-1">
              {TERMS_AND_CONDITIONS_TITLE}
            </label>
            <textarea
              rows={9}
              value={form.termsConditions}
              onChange={(e) => setForm({ ...form, termsConditions: e.target.value })}
              className="input-field font-mono text-[12.5px] leading-relaxed"
            />
          </div>
        </div>

        <div className="flex justify-end gap-3">
          <Link href="/admin/products" className="btn-secondary">Cancel</Link>
          <button type="submit" disabled={submitting} className="btn-primary !px-8">
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            Create Product
          </button>
        </div>
      </form>
    </AdminShell>
  );
}
