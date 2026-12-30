"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, Eye, FileText, Search } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import { NEW_NOTIFICATION_EVENT } from "@/components/MarkNotificationsReadOnOpen";
import type {
  QuotationRequestRecord,
  QuotationRequestStatus,
} from "@/lib/quotation-requests-store";

type TabType = "ALL" | "PURCHASE" | "RENTAL";

const STATUS_BADGE: Record<QuotationRequestStatus, { label: string; cls: string }> = {
  PENDING_ADMIN_REVIEW: {
    label: "Pending Review",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  APPROVED_QUOTED: {
    label: "Approved / Quoted",
    cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  REJECTED: {
    label: "Rejected",
    cls: "bg-red-50 text-red-800 border-red-200",
  },
};

const GROUP_TZ = "Asia/Kolkata";

function dateKeyOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "0000-00-00";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: GROUP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function dateHeadingOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown Date";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: GROUP_TZ,
    weekday: "short",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(d);
}

function shortDate(val: string | null): string {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: GROUP_TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function AdminQuotationRequestsClient({
  initialQuotations,
}: {
  initialQuotations: QuotationRequestRecord[];
}) {
  const [quotations, setQuotations] = useState<QuotationRequestRecord[]>(initialQuotations);
  const [activeTab, setActiveTab] = useState<TabType>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/quotation-requests", {
        cache: "no-store",
        credentials: "include",
      });
      if (res.ok) {
        const data = await res.json();
        setQuotations(data.quotations ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Keep counts fresh if returning from review page
    reload();
  }, [reload]);

  useEffect(() => {
    function handleNewNotif(e: Event) {
      const detail = (e as CustomEvent<{ portal?: string }>).detail;
      if (detail?.portal === "admin") reload();
    }
    window.addEventListener(NEW_NOTIFICATION_EVENT, handleNewNotif);
    return () => window.removeEventListener(NEW_NOTIFICATION_EVENT, handleNewNotif);
  }, [reload]);

  const counts = useMemo(
    () => ({
      all: quotations.length,
      purchase: quotations.filter((q) => q.requestType === "PURCHASE").length,
      rental: quotations.filter((q) => q.requestType === "RENTAL").length,
    }),
    [quotations]
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return quotations.filter((q) => {
      if (activeTab !== "ALL" && q.requestType !== activeTab) return false;
      if (statusFilter && q.status !== statusFilter) return false;
      if (needle) {
        const hit =
          q.requestCode.toLowerCase().includes(needle) ||
          q.customerName.toLowerCase().includes(needle) ||
          q.customerEmail.toLowerCase().includes(needle) ||
          q.productName.toLowerCase().includes(needle) ||
          q.productSku.toLowerCase().includes(needle);
        if (!hit) return false;
      }
      return true;
    });
  }, [quotations, activeTab, statusFilter, search]);

  const grouped = useMemo(() => {
    const map = new Map<string, { label: string; items: QuotationRequestRecord[] }>();
    for (const q of filtered) {
      const k = dateKeyOf(q.createdAt);
      const ex = map.get(k);
      if (ex) ex.items.push(q);
      else map.set(k, { label: dateHeadingOf(q.createdAt), items: [q] });
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([dateKey, group]) => ({
        dateKey,
        label: group.label,
        items: group.items.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
      }));
  }, [filtered]);

  return (
    <div className="space-y-5">
      {/* Purchase / Rental Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-black/10 pb-3">
        {(
          [
            { key: "ALL", label: "All Requests", count: counts.all },
            { key: "PURCHASE", label: "Purchase Quotations", count: counts.purchase },
            { key: "RENTAL", label: "Rental Quotations", count: counts.rental },
          ] as Array<{ key: TabType; label: string; count: number }>
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-md text-[13px] font-semibold transition-all cursor-pointer border ${
                active
                  ? "bg-[#0b192c] text-[#dfc18b] border-[#0b192c] shadow-sm"
                  : "bg-white text-[#3e5268] border-black/10 hover:bg-[#f6f0e4]"
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                  active ? "bg-[#dfc18b] text-[#0b192c]" : "bg-black/[0.06] text-[#0b192c]"
                }`}
              >
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search & Status Filter */}
      <div className="corner-card rounded-md bg-white p-4 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-[#5c6e82] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search quotation ID, customer, email, or product..."
            className="input-field !pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field !w-auto min-w-[200px]"
        >
          <option value="">All Statuses</option>
          <option value="PENDING_ADMIN_REVIEW">Pending Review</option>
          <option value="APPROVED_QUOTED">Approved / Quoted</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </div>

      {/* Date-grouped Lists */}
      {loading && quotations.length === 0 ? (
        <div className="corner-card rounded-md bg-white p-10 text-center text-[#5c6e82]">
          Loading quotation requests...
        </div>
      ) : grouped.length === 0 ? (
        <div className="corner-card rounded-md bg-white p-12 text-center space-y-2 text-[#516276]">
          <FileText className="w-8 h-8 text-[#8a6526]/70 mx-auto" />
          <p className="font-semibold text-[#0b192c]">No quotation requests found</p>
          <p className="text-[13px]">
            Customer purchase and rental quotation requests will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map((group) => (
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
                  {group.items.length} {group.items.length === 1 ? "request" : "requests"}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px] min-w-[980px]">
                  <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
                    <tr>
                      <th className="py-3 px-4">Quotation ID</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-4">Type</th>
                      <th className="py-3 px-4">Qty</th>
                      <th className="py-3 px-4">Dates / Dimensions</th>
                      <th className="py-3 px-4">Pricing</th>
                      <th className="py-3 px-4">Submitted</th>
                      <th className="py-3 px-4">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {group.items.map((q) => {
                      const badge = STATUS_BADGE[q.status];
                      const amount =
                        q.status === "APPROVED_QUOTED" && q.confirmedTotal !== null
                          ? q.confirmedTotal
                          : q.estimatedTotal;
                      return (
                        <tr key={q.id} className="hover:bg-[#f6f0e4]">
                          <td className="py-3 px-4 font-mono font-medium whitespace-nowrap">
                            <Link
                              href={`/admin/quotations/${q.id}`}
                              className="inline-flex items-center gap-1.5 text-[#0b192c] hover:text-[#8a6526] hover:underline no-underline"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#8a6526] shrink-0" />
                              <span>{q.requestCode}</span>
                            </Link>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-[#0b192c]">{q.customerName}</p>
                            <p className="text-[11px] text-[#5c6e82]">{q.customerEmail}</p>
                          </td>
                          <td className="py-3 px-4 min-w-[190px]">
                            <div className="flex items-center gap-2.5">
                              <img
                                src={q.productImageUrl || "/images/product-1.jpg"}
                                alt=""
                                className="w-10 h-8 object-cover rounded border border-black/10 shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-medium text-[#0b192c] truncate">
                                  {q.productName}
                                </p>
                                <p className="text-[11px] font-mono text-[#5c6e82]">
                                  {q.productSku}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                q.requestType === "RENTAL"
                                  ? "bg-[#dfc18b]/25 text-[#6e4e18] border-[#c69c53]/40"
                                  : "bg-[#0b192c] text-white border-[#0b192c]"
                              }`}
                            >
                              {q.requestType === "RENTAL" ? "Rental" : "Purchase"}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-medium">{q.quantity}</td>
                          <td className="py-3 px-4 text-[12px] text-[#3e5268] whitespace-nowrap">
                            {q.requestType === "RENTAL" ? (
                              <div className="space-y-0.5">
                                <p>
                                  {shortDate(q.startDate)} → {shortDate(q.endDate)} ({q.rentalDays}d)
                                </p>
                                {q.requestedWidth && q.requestedHeight && (
                                  <p className="text-[#5c6e82]">
                                    {q.requestedWidth} × {q.requestedHeight}{" "}
                                    {q.measurementUnit || "ft"}
                                  </p>
                                )}
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <p className="font-semibold text-[#0b192c]">
                              {formatCurrency(amount)}
                            </p>
                            <p className="text-[11px] text-[#5c6e82]">
                              {q.status === "APPROVED_QUOTED" ? "Confirmed" : "Est. incl. GST"}
                            </p>
                            {q.status === "APPROVED_QUOTED" &&
                              (q.confirmedDiscountAmount ?? 0) > 0 && (
                                <p className="text-[11px] font-medium text-emerald-700">
                                  −{formatCurrency(q.confirmedDiscountAmount!)} off
                                </p>
                              )}
                          </td>
                          <td className="py-3 px-4 text-[#3e5268] whitespace-nowrap">
                            {shortDate(q.createdAt)}
                          </td>
                          <td className="py-3 px-4 space-y-1">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            {(q.customerDecision === "ACCEPTED" || q.bookingRequestId) && (
                              <div>
                                {q.bookingRequestId ? (
                                  <Link
                                    href={`/admin/bookings/${q.bookingRequestId}`}
                                    className="inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300 whitespace-nowrap hover:underline no-underline"
                                  >
                                    Accepted · {q.bookingRequestCode || "View Booking"}
                                  </Link>
                                ) : (
                                  <span className="inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-emerald-100 text-emerald-900 border border-emerald-300 whitespace-nowrap">
                                    Customer Accepted
                                  </span>
                                )}
                              </div>
                            )}
                            {q.customerDecision === "DECLINED" && (
                              <div>
                                <span className="inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-neutral-100 text-neutral-800 border border-neutral-300 whitespace-nowrap">
                                  Customer Declined
                                </span>
                              </div>
                            )}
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
