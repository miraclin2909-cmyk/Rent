"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Eye, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminShell } from "@/components/AdminShell";
import { formatCurrency } from "@/lib/format";

interface AdminProductRow {
  id: string;
  sku: string;
  name: string;
  slug: string;
  buyPrice: number | null;
  rentPrice: number | null;
  rentalBasis: string;
  buyEnabled: boolean;
  rentEnabled: boolean;
  isFeatured: boolean;
  isActive: boolean;
  images: Array<{ url: string }>;
  inventory: { totalQuantity: number; availableQuantity: number } | null;
}

export default function AdminProductsPage() {
  const [products, setProducts] = useState<AdminProductRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const pRes = await fetch("/api/admin/products", { cache: "no-store", credentials: "include" });
      if (pRes.status === 401 || pRes.status === 403) {
        window.location.assign("/admin/login?next=/admin/products");
        return;
      }
      if (pRes.ok) setProducts((await pRes.json()).products ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleField(id: string, field: "isActive" | "isFeatured", val: boolean) {
    const res = await fetch(`/api/admin/products/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ [field]: val }),
    });
    if (res.ok) {
      if (field === "isActive") {
        toast.success(val ? "Product marked Active." : "Product marked Inactive (hidden from customers).");
      } else {
        toast.success(val ? "Product marked Featured." : "Product removed from Featured.");
      }
      load();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Update failed.");
    }
  }

  async function deleteProduct(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/admin/products/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Delete failed");
        return;
      }
      toast.success(data.message || "Product permanently deleted.");
      setConfirmDeleteId(null);
      await load();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <AdminShell
      title="Product Management"
      subtitle="Create, configure, and toggle featured/active status for your LED products"
      actions={
        <Link href="/admin/products/add" className="btn-primary !py-2 !px-4 !text-[13px]">
          <Plus className="w-4 h-4" />
          Add Product
        </Link>
      }
    >
      <div className="space-y-6">
        {/* Products Table */}
        <div className="corner-card rounded-md bg-white overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-[#5c6e82]">Loading products...</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] min-w-[820px]">
                <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
                  <tr>
                    <th className="py-3 px-4">Product</th>
                    <th className="py-3 px-4">Buy Price</th>
                    <th className="py-3 px-4">Rent Rate</th>
                    <th className="py-3 px-4">Stock</th>
                    <th className="py-3 px-4">Modes</th>
                    <th className="py-3 px-4">Featured</th>
                    <th className="py-3 px-4">Active</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {products.map((p) => (
                    <tr key={p.id} className="hover:bg-[#f6f0e4]">
                      <td className="py-3 px-4 min-w-[220px]">
                        <div className="flex items-center gap-3">
                          <img
                            src={p.images[0]?.url || "/images/product-1.jpg"}
                            alt=""
                            className="w-12 h-9 object-cover rounded border border-black/10 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#0b192c] truncate">{p.name}</p>
                            <p className="text-[11px] font-mono text-[#5c6e82]">{p.sku}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {p.buyEnabled ? formatCurrency(p.buyPrice) : "—"}
                      </td>
                      <td className="py-3 px-4">
                        {p.rentEnabled
                          ? `${formatCurrency(p.rentPrice)}/${p.rentalBasis.slice(0, 2).toLowerCase()}`
                          : "—"}
                      </td>
                      <td className="py-3 px-4 font-medium">
                        {p.inventory?.availableQuantity ?? 0} / {p.inventory?.totalQuantity ?? 0}
                      </td>
                      <td className="py-3 px-4 text-[11px]">
                        {p.buyEnabled && p.rentEnabled
                          ? "Buy & Rent"
                          : p.buyEnabled
                          ? "Buy Only"
                          : "Rent Only"}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => toggleField(p.id, "isFeatured", !p.isFeatured)}
                          className={`p-1.5 rounded border cursor-pointer ${
                            p.isFeatured
                              ? "bg-[#dfc18b]/30 border-[#dfc18b] text-[#6e4e18]"
                              : "bg-white border-black/10 text-[#728194]"
                          }`}
                          title="Toggle featured"
                        >
                          <Star className="w-3.5 h-3.5" fill={p.isFeatured ? "currentColor" : "none"} />
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => toggleField(p.id, "isActive", !p.isActive)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                            p.isActive
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : "bg-neutral-100 text-neutral-600 border-neutral-200"
                          }`}
                          title={p.isActive ? "Click to mark Inactive (keeps product in admin)" : "Click to mark Active"}
                        >
                          {p.isActive ? "Active" : "Inactive"}
                        </button>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={`/admin/products/${p.id}/edit`}
                            prefetch={false}
                            className="btn-primary !py-1 !px-2.5 !text-[11px] no-underline"
                          >
                            <Pencil className="w-3 h-3" />
                            Edit
                          </Link>
                          <a
                            href={`/products/${p.slug}?preview=1`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-secondary !py-1 !px-2.5 !text-[11px] no-underline"
                          >
                            <Eye className="w-3 h-3" />
                            Preview
                          </a>
                          {confirmDeleteId === p.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingId === p.id}
                                onClick={() => deleteProduct(p.id)}
                                className="px-2 py-1 rounded text-[11px] font-semibold bg-red-600 text-white hover:bg-red-700 cursor-pointer disabled:opacity-50"
                              >
                                {deletingId === p.id ? "..." : "Delete Permanently"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded text-[11px] border border-black/15 bg-white hover:bg-black/5 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="p-1.5 rounded border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                              aria-label={`Delete ${p.sku}`}
                              title="Permanently delete product"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
