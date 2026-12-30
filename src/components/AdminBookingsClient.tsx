"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { BookingStatus } from "@prisma/client";
import { Calendar, Eye, Search } from "lucide-react";
import { BookingTypeBadge } from "@/components/StatusBadge";
import { InlineStatusSelect } from "@/components/InlineStatusSelect";
import { formatDate } from "@/lib/format";
import { replaceCurrentNavigationUrl } from "@/lib/nav-history";

export interface AdminBookingRow {
  id: string;
  requestCode: string;
  customerName: string;
  bookingType: "BUY" | "RENT";
  status: BookingStatus;
  createdAt: string;
  items: Array<{
    quantity: number;
    product: { sku: string; name: string; images: Array<{ url: string }> };
  }>;
  rentalDetail: { startDate: string; endDate: string } | null;
}

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: "", label: "All Statuses" },
  { value: "PENDING_ADMIN_VERIFICATION", label: "Pending Review" },
  { value: "APPROVED_PAYMENT_PENDING", label: "Approved / Payment Pending" },
  { value: "PAYMENT_UNDER_VERIFICATION", label: "Payment Under Verification" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "PROCESSING", label: "Processing" },
  { value: "SHIPPED", label: "Shipped" },
  { value: "RENTAL_ACTIVE", label: "Rental Active" },
  { value: "COMPLETED", label: "Completed" },
  { value: "REJECTED", label: "Rejected" },
  { value: "CANCELLED", label: "Cancelled" },
];

const BOOKING_GROUP_TIMEZONE = "Asia/Kolkata";

function getDateGroupKey(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "0000-00-00";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: BOOKING_GROUP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function formatDateHeading(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Unknown Date";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: BOOKING_GROUP_TIMEZONE,
    weekday: "short",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(d);
}

function formatDateColumn(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: BOOKING_GROUP_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

function groupBookingsByDate(
  rows: AdminBookingRow[]
): Array<{ dateKey: string; label: string; bookings: AdminBookingRow[] }> {
  const map = new Map<string, { label: string; bookings: AdminBookingRow[] }>();
  for (const row of rows) {
    const key = getDateGroupKey(row.createdAt);
    const existing = map.get(key);
    if (existing) {
      existing.bookings.push(row);
    } else {
      map.set(key, { label: formatDateHeading(row.createdAt), bookings: [row] });
    }
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateKey, group]) => ({
      dateKey,
      label: group.label,
      bookings: [...group.bookings].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    }));
}

export function AdminBookingsClient({
  initialBookings,
  initialView = "",
  initialStatus = "",
  initialType = "",
  initialQ = "",
  initialStatusError = "",
}: {
  initialBookings: AdminBookingRow[];
  initialView?: string;
  initialStatus?: string;
  initialType?: string;
  initialQ?: string;
  initialStatusError?: string;
}) {
  const [bookings, setBookings] = useState<AdminBookingRow[]>(initialBookings);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialStatusError || null);
  const [status, setStatus] = useState(initialStatus);
  const [type, setType] = useState(initialType);
  const [q, setQ] = useState(initialQ);
  const [debouncedQ, setDebouncedQ] = useState(initialQ);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q), 250);
    return () => clearTimeout(timer);
  }, [q]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (initialView) params.set("view", initialView);
        if (status) params.set("status", status);
        if (type) params.set("type", type);
        if (debouncedQ.trim()) params.set("q", debouncedQ.trim());

        if (typeof window !== "undefined") {
          const nextUrl = params.toString()
            ? `/admin/bookings?${params.toString()}`
            : "/admin/bookings";
          window.history.replaceState(null, "", nextUrl);
          replaceCurrentNavigationUrl(nextUrl);
        }

        const res = await fetch(`/api/admin/bookings?${params.toString()}`, {
          cache: "no-store",
          credentials: "include",
          signal,
        });
        if (res.status === 401 || res.status === 403) {
          window.location.assign("/admin/login");
          return;
        }
        if (!res.ok) {
          const data = await res.json().catch(() => null);
          setError(data?.error || "Failed to load booking requests.");
          return;
        }
        setBookings((await res.json()).bookings ?? []);
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setError("Network error while filtering bookings.");
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [initialView, status, type, debouncedQ]
  );

  useEffect(() => {
    if (!initialized) {
      setInitialized(true);
      return;
    }
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [status, type, debouncedQ, initialized, load]);

  const returnToPath = initialView
    ? `/admin/bookings?view=${encodeURIComponent(initialView)}`
    : "/admin/bookings";

  const groupedBookings = useMemo(() => groupBookingsByDate(bookings), [bookings]);

  return (
    <div className="space-y-5">
      <div className="corner-card rounded-md bg-white p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#5c6e82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search request ID, customer name, or email..."
            className="input-field !pl-9"
          />
        </div>
        {!initialView && (
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="input-field !w-auto min-w-[200px]"
          >
            {STATUS_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        )}
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="input-field !w-auto min-w-[140px]"
        >
          <option value="">All Types</option>
          <option value="BUY">Buy</option>
          <option value="RENT">Rent</option>
        </select>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800 flex items-center justify-between"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => load()}
            className="text-[12px] font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="corner-card rounded-md bg-white p-10 text-center text-[#5c6e82]">
          Updating booking requests...
        </div>
      ) : groupedBookings.length === 0 ? (
        <div className="corner-card rounded-md bg-white p-12 text-center text-[#516276]">
          No booking requests match filters.
        </div>
      ) : (
        <div className="space-y-6">
          {groupedBookings.map((group) => (
            <section
              key={group.dateKey}
              className="corner-card rounded-md bg-white overflow-hidden"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#0b192c] border-b border-[#dfc18b]/35">
                <h2 className="inline-flex items-center gap-2 text-[14px] font-semibold tracking-wide text-white">
                  <Calendar className="w-4 h-4 text-[#dfc18b] shrink-0" />
                  <span>{group.label}</span>
                </h2>
                <span className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold bg-[#dfc18b]/20 text-[#dfc18b] border border-[#dfc18b]/35">
                  {group.bookings.length}{" "}
                  {group.bookings.length === 1 ? "request" : "requests"}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px] min-w-[900px]">
                  <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
                    <tr>
                      <th className="py-3 px-4">Request ID</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Qty</th>
                      <th className="py-3 px-4">Request Date</th>
                      <th className="py-3 px-4">Rental Period</th>
                      <th className="py-3 px-4">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {group.bookings.map((b) => {
                      const item = b.items[0];
                      return (
                        <tr key={b.id} className="hover:bg-[#f6f0e4]">
                          <td className="py-3 px-4 font-mono font-medium text-[#0b192c]">
                            <a
                              href={`/admin/bookings/${b.id}`}
                              title="Preview booking details"
                              className="inline-flex items-center gap-1.5 text-[#0b192c] hover:text-[#8a6526] hover:underline no-underline"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#8a6526] shrink-0" />
                              <span>{b.requestCode}</span>
                            </a>
                          </td>
                          <td className="py-3 px-4 font-medium">{b.customerName}</td>
                          <td className="py-3 px-4 min-w-[200px]">
                            <div className="flex items-center gap-2.5">
                              <img
                                src={item?.product.images[0]?.url || "/images/product-1.jpg"}
                                alt=""
                                className="w-10 h-8 object-cover rounded border border-black/10 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-medium text-[#0b192c] truncate">
                                  {item?.product.name ?? "<PRODUCT_NAME>"}
                                </p>
                                <p className="text-[11px] font-mono text-[#5c6e82]">
                                  {item?.product.sku}
                                  {b.items.length > 1 ? ` (+${b.items.length - 1} more)` : ""}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <BookingTypeBadge type={b.bookingType} />
                          </td>
                          <td className="py-3 px-4 font-medium">
                            {b.items.reduce((s, i) => s + i.quantity, 0)}
                          </td>
                          <td className="py-3 px-4 text-[#3e5268] whitespace-nowrap">
                            {formatDateColumn(b.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-[#3e5268] whitespace-nowrap">
                            {b.rentalDetail
                              ? `${formatDate(b.rentalDetail.startDate)} → ${formatDate(
                                  b.rentalDetail.endDate
                                )}`
                              : "—"}
                          </td>
                          <td className="py-3 px-4">
                            <InlineStatusSelect
                              bookingId={b.id}
                              requestCode={b.requestCode}
                              bookingType={b.bookingType}
                              initialStatus={b.status}
                              returnTo={returnToPath}
                              onStatusChanged={(next) =>
                                setBookings((prev) =>
                                  prev.map((row) =>
                                    row.id === b.id ? { ...row, status: next } : row
                                  )
                                )
                              }
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
