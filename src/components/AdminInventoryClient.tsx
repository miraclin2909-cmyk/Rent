"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { formatDateTime } from "@/lib/format";

export interface InventoryRowItem {
  id: string;
  productId: string;
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  rentedQuantity: number;
  soldQuantity: number;
  damagedQuantity: number;
  reorderThreshold: number;
  product: {
    sku: string;
    name: string;
    prepBufferDays: number;
    category: { name: string };
  };
}

export interface InventoryTxItem {
  id: string;
  type: string;
  quantityDelta: number;
  previousAvailable: number;
  newAvailable: number;
  notes: string | null;
  createdAt: string;
  inventory: { product: { sku: string; name: string } };
  bookingRequest: { requestCode: string } | null;
}

export function AdminInventoryClient({
  initialInventory,
  initialTransactions,
  initialSuccess = false,
  initialError = "",
}: {
  initialInventory: InventoryRowItem[];
  initialTransactions: InventoryTxItem[];
  initialSuccess?: boolean;
  initialError?: string;
}) {
  const [inventory, setInventory] = useState<InventoryRowItem[]>(initialInventory);
  const [transactions, setTransactions] = useState<InventoryTxItem[]>(initialTransactions);
  const [adjusting, setAdjusting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(
    initialSuccess ? "Inventory stock updated successfully." : null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(initialError || null);

  const [adj, setAdj] = useState({
    productId: initialInventory[0]?.productId ?? "",
    type: "RESTOCK",
    quantityDelta: 1,
    notes: "",
  });

  const selectedRow = inventory.find((i) => i.productId === adj.productId);

  async function refreshFromApi() {
    const res = await fetch("/api/admin/inventory", {
      cache: "no-store",
      credentials: "include",
    });
    if (res.status === 401 || res.status === 403) {
      window.location.assign("/admin/login?next=/admin/inventory");
      return;
    }
    if (res.ok) {
      const data = await res.json();
      setInventory(data.inventory ?? []);
      setTransactions(data.transactions ?? []);
    }
  }

  async function handleAdjust(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!adj.productId) {
      setErrorMsg("Please select a product from the dropdown.");
      return;
    }
    setAdjusting(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/admin/inventory/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          productId: adj.productId,
          type: adj.type,
          quantityDelta: Number(adj.quantityDelta),
          notes: adj.notes,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || res.status === 403) {
        window.location.assign("/admin/login?next=/admin/inventory");
        return;
      }
      if (!res.ok) {
        setErrorMsg(data.error || "Stock adjustment failed.");
        toast.error(data.error || "Stock adjustment failed.");
        return;
      }
      setStatusMsg("Inventory stock updated successfully.");
      toast.success("Inventory updated.");
      setAdj((p) => ({ ...p, quantityDelta: 1, notes: "" }));
      await refreshFromApi();
    } catch {
      setErrorMsg("Network error while updating inventory.");
    } finally {
      setAdjusting(false);
    }
  }

  const totalUnits = inventory.reduce((s, r) => s + r.totalQuantity, 0);
  const availUnits = inventory.reduce((s, r) => s + r.availableQuantity, 0);
  const reservedUnits = inventory.reduce((s, r) => s + r.reservedQuantity, 0);
  const rentedUnits = inventory.reduce((s, r) => s + r.rentedQuantity, 0);

  return (
    <div className="space-y-6">
      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="corner-card rounded-md bg-white p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
            Total Stock
          </p>
          <p className="text-[26px] font-semibold text-[#0b192c] mt-1">{totalUnits}</p>
        </div>
        <div className="corner-card rounded-md bg-[#dfc18b]/15 p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#8a6526] font-semibold">
            Available Units
          </p>
          <p className="text-[26px] font-semibold text-[#0b192c] mt-1">{availUnits}</p>
        </div>
        <div className="corner-card rounded-md bg-white p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
            Reserved Units
          </p>
          <p className="text-[26px] font-semibold text-amber-700 mt-1">{reservedUnits}</p>
        </div>
        <div className="corner-card rounded-md bg-white p-4">
          <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
            Currently Rented
          </p>
          <p className="text-[26px] font-semibold text-indigo-700 mt-1">{rentedUnits}</p>
        </div>
      </div>

      {/* Adjust Stock Panel (Native POST fallback + JS enhancement) */}
      <form
        method="POST"
        action="/api/admin/inventory/adjust"
        onSubmit={handleAdjust}
        className="corner-card rounded-md bg-white p-5 space-y-4"
      >
        <input type="hidden" name="returnTo" value="/admin/inventory" />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-semibold">Record Stock Adjustment</h2>
          {selectedRow && (
            <span className="text-[12px] text-[#3e5268]">
              Selected:{" "}
              <strong className="font-mono text-[#0b192c]">{selectedRow.product.sku}</strong> ·
              Available: <strong className="text-emerald-700">{selectedRow.availableQuantity}</strong>{" "}
              / Total: <strong>{selectedRow.totalQuantity}</strong>
            </span>
          )}
        </div>

        {statusMsg && (
          <div
            role="status"
            className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-[13px] text-emerald-900 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] text-red-900"
          >
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
          <div className="sm:col-span-2">
            <label htmlFor="inv-product-select" className="block text-[11px] font-medium mb-1">
              Product *
            </label>
            <select
              id="inv-product-select"
              name="productId"
              required
              value={adj.productId}
              onChange={(e) => setAdj((prev) => ({ ...prev, productId: e.target.value }))}
              className="input-field bg-white text-[#0b192c] appearance-auto cursor-pointer"
            >
              {inventory.length === 0 ? (
                <option value="">No products found</option>
              ) : (
                inventory.map((i) => (
                  <option key={i.id} value={i.productId} className="bg-white text-[#0b192c]">
                    {i.product.sku} — {i.product.name} (Avail: {i.availableQuantity})
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label htmlFor="inv-action-select" className="block text-[11px] font-medium mb-1">
              Action *
            </label>
            <select
              id="inv-action-select"
              name="type"
              value={adj.type}
              onChange={(e) => setAdj((prev) => ({ ...prev, type: e.target.value }))}
              className="input-field bg-white text-[#0b192c] appearance-auto cursor-pointer"
            >
              <option value="RESTOCK">Restock (+)</option>
              <option value="DAMAGE">Mark Damaged</option>
              <option value="ADJUSTMENT">Manual Adjustment (+/-)</option>
            </select>
          </div>
          <div>
            <label htmlFor="inv-qty-input" className="block text-[11px] font-medium mb-1">
              Quantity *
            </label>
            <input
              id="inv-qty-input"
              name="quantityDelta"
              type="number"
              required
              value={adj.quantityDelta}
              onChange={(e) =>
                setAdj((prev) => ({ ...prev, quantityDelta: Number(e.target.value) }))
              }
              className="input-field"
            />
          </div>
          <button
            type="submit"
            disabled={adjusting || inventory.length === 0}
            className="btn-primary !py-2.5"
          >
            {adjusting && <Loader2 className="w-4 h-4 animate-spin" />}
            Update Stock
          </button>
        </div>

        <input
          type="text"
          name="notes"
          required
          placeholder="Reason / audit note (e.g. Restock batch #12)..."
          value={adj.notes}
          onChange={(e) => setAdj((prev) => ({ ...prev, notes: e.target.value }))}
          className="input-field"
        />
      </form>

      {/* Stock Table */}
      <div className="corner-card rounded-md bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black/10 font-semibold text-[15px]">
          Live Product Stock ({inventory.length})
        </div>
        {inventory.length === 0 ? (
          <div className="p-10 text-center text-[#5c6e82]">No inventory records found.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] min-w-[820px]">
              <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
                <tr>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Total</th>
                  <th className="py-3 px-4">Available</th>
                  <th className="py-3 px-4">Reserved</th>
                  <th className="py-3 px-4">Rented</th>
                  <th className="py-3 px-4">Sold</th>
                  <th className="py-3 px-4">Damaged</th>
                  <th className="py-3 px-4">Buffer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {inventory.map((row) => (
                  <tr
                    key={row.id}
                    className={`hover:bg-[#f6f0e4] ${
                      row.productId === adj.productId ? "bg-[#dfc18b]/[0.08]" : ""
                    }`}
                  >
                    <td className="py-3 px-4 font-mono font-medium">{row.product.sku}</td>
                    <td className="py-3 px-4 font-medium">{row.product.name}</td>
                    <td className="py-3 px-4">{row.totalQuantity}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`font-semibold ${
                          row.availableQuantity <= row.reorderThreshold
                            ? "text-amber-700"
                            : "text-emerald-700"
                        }`}
                      >
                        {row.availableQuantity}
                      </span>
                    </td>
                    <td className="py-3 px-4">{row.reservedQuantity}</td>
                    <td className="py-3 px-4">{row.rentedQuantity}</td>
                    <td className="py-3 px-4">{row.soldQuantity}</td>
                    <td className="py-3 px-4">{row.damagedQuantity}</td>
                    <td className="py-3 px-4 text-[#5c6e82]">{row.product.prepBufferDays}d</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* History */}
      <div className="corner-card rounded-md bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-black/10 font-semibold text-[15px]">
          Inventory Movement History
        </div>
        {transactions.length === 0 ? (
          <div className="p-8 text-center text-[#5c6e82] text-[13px]">
            No inventory movements recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px] min-w-[720px]">
              <thead className="bg-[#f6f0e4] uppercase tracking-wider text-[#516276]">
                <tr>
                  <th className="py-2.5 px-4">Date</th>
                  <th className="py-2.5 px-4">SKU</th>
                  <th className="py-2.5 px-4">Type</th>
                  <th className="py-2.5 px-4">Delta</th>
                  <th className="py-2.5 px-4">Available</th>
                  <th className="py-2.5 px-4">Booking</th>
                  <th className="py-2.5 px-4">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {transactions.map((t) => {
                  const availDelta = t.newAvailable - t.previousAvailable;
                  const deltaLabel =
                    availDelta > 0 ? `+${availDelta}` : `${availDelta}`;
                  const deltaColor =
                    availDelta > 0
                      ? "text-emerald-700 font-semibold"
                      : availDelta < 0
                      ? "text-red-700 font-semibold"
                      : "text-[#5c6e82] font-medium";
                  const showNote =
                    t.type === "SELL" && availDelta === 0
                      ? "res. → sold"
                      : t.quantityDelta !== availDelta && t.quantityDelta > 0
                      ? `total +${t.quantityDelta}`
                      : null;

                  return (
                    <tr key={t.id}>
                      <td className="py-2.5 px-4 text-[#516276] whitespace-nowrap">
                        {formatDateTime(t.createdAt)}
                      </td>
                      <td className="py-2.5 px-4 font-mono">{t.inventory.product.sku}</td>
                      <td className="py-2.5 px-4 font-medium">{t.type}</td>
                      <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                        <span className={deltaColor}>{deltaLabel}</span>
                        {showNote && (
                          <span className="ml-1.5 font-sans text-[10.5px] text-[#5c6e82]">
                            ({showNote})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {t.previousAvailable} → <strong>{t.newAvailable}</strong>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[#3e5268]">
                        {t.bookingRequest?.requestCode || "—"}
                      </td>
                      <td className="py-2.5 px-4 text-[#3e5268]">{t.notes || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
