import Link from "next/link";
import { redirect } from "next/navigation";
import { Download } from "lucide-react";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import {
  BookingStatusBadge,
  BookingTypeBadge,
  PaymentStatusBadge,
} from "@/components/StatusBadge";
import {
  REPORT_PERIOD_META,
  buildAdminReport,
  parseReportPeriod,
  type ReportPeriod,
} from "@/lib/reports-data";
import { formatCurrency, formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

const PERIOD_TABS: ReportPeriod[] = ["daily", "weekly", "monthly", "annually"];

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/reports");
  }

  const sp = await searchParams;
  const period = parseReportPeriod(typeof sp.period === "string" ? sp.period : null);
  const meta = REPORT_PERIOD_META[period];
  const data = await buildAdminReport(period);

  const maxBucketBookings = Math.max(1, ...data.buckets.map((b) => b.totalBookings));

  return (
    <AdminShell
      title="Reports & Export"
      subtitle={`${meta.label} analytics (${meta.subtitle}) derived directly from PostgreSQL`}
      actions={
        <a
          href={`/api/admin/reports?period=${period}&format=csv`}
          className="btn-primary !py-2 !px-4 !text-[13px]"
        >
          <Download className="w-4 h-4" />
          Export {meta.label} CSV
        </a>
      }
    >
      <div className="space-y-6">
        {/* Timeframe Selector (Native links — works instantaneously without client JS) */}
        <div className="corner-card rounded-md bg-white p-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {PERIOD_TABS.map((tab) => {
              const active = tab === period;
              return (
                <a
                  key={tab}
                  href={`/admin/reports?period=${tab}`}
                  className={`px-4 py-2 rounded-md text-[13px] font-semibold border transition-colors no-underline ${
                    active
                      ? "bg-[#0b192c] text-white border-[#0b192c]"
                      : "bg-white text-[#1e324a] border-black/15 hover:border-black/40"
                  }`}
                >
                  {REPORT_PERIOD_META[tab].label}
                </a>
              );
            })}
          </div>
          <p className="text-[12px] text-[#516276] pr-1">
            Showing: <strong className="text-[#0b192c]">{meta.subtitle}</strong>
          </p>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="corner-card rounded-md bg-white p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#5c6e82] font-semibold">
              Total Bookings
            </p>
            <p className="text-[26px] font-semibold mt-1">{data.totals.bookings}</p>
          </div>
          <div className="corner-card rounded-md bg-white p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#5c6e82] font-semibold">
              Purchase Requests
            </p>
            <p className="text-[26px] font-semibold mt-1">{data.totals.buyBookings}</p>
          </div>
          <div className="corner-card rounded-md bg-white p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#5c6e82] font-semibold">
              Rental Requests
            </p>
            <p className="text-[26px] font-semibold mt-1">{data.totals.rentBookings}</p>
          </div>
          <div className="corner-card rounded-md bg-amber-50 border border-amber-200 p-4">
            <p className="text-[11px] uppercase tracking-wider text-amber-800 font-semibold">
              Pending Value ({data.totals.pendingCount})
            </p>
            <p className="text-[22px] font-semibold text-amber-950 mt-1">
              {formatCurrency(data.totals.pendingValue)}
            </p>
          </div>
          <div className="corner-card rounded-md bg-[#dfc18b]/15 p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#8a6526] font-semibold">
              Verified Revenue
            </p>
            <p className="text-[22px] font-semibold text-[#0b192c] mt-1">
              {formatCurrency(data.totals.verifiedRevenue)}
            </p>
          </div>
        </div>

        {/* Visual Bar Distribution (Pure CSS — crisp SSR rendering) */}
        <div className="corner-card rounded-md bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[15px] font-semibold text-[#0b192c]">
              {meta.label} Bookings Volume
            </h2>
            <div className="flex items-center gap-4 text-[11px] text-[#516276]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0b192c]" />
                Buy
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#dfc18b]" />
                Rent
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <div className="min-w-[540px] flex items-end gap-2 h-48 pt-6 pb-2 border-b border-black/10">
              {data.buckets.map((bucket) => {
                const buyPct = (bucket.buyBookings / maxBucketBookings) * 100;
                const rentPct = (bucket.rentBookings / maxBucketBookings) * 100;
                return (
                  <div
                    key={bucket.key}
                    className="flex-1 flex flex-col items-center justify-end h-full gap-1.5"
                    title={`${bucket.label}: ${bucket.totalBookings} total (${bucket.buyBookings} buy, ${bucket.rentBookings} rent)`}
                  >
                    <span className="text-[10.5px] font-semibold text-[#1e324a]">
                      {bucket.totalBookings > 0 ? bucket.totalBookings : ""}
                    </span>
                    <div className="w-full max-w-[34px] h-full flex flex-col justify-end gap-0.5">
                      {bucket.rentBookings > 0 && (
                        <div
                          className="w-full rounded-t-sm bg-[#dfc18b]"
                          style={{ height: `${Math.max(8, rentPct)}%` }}
                        />
                      )}
                      {bucket.buyBookings > 0 && (
                        <div
                          className="w-full rounded-t-sm bg-[#0b192c]"
                          style={{ height: `${Math.max(8, buyPct)}%` }}
                        />
                      )}
                      {bucket.totalBookings === 0 && (
                        <div className="w-full h-[2px] bg-black/10" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="min-w-[540px] flex gap-2 pt-2">
              {data.buckets.map((bucket) => (
                <span
                  key={bucket.key}
                  className="flex-1 text-center text-[10.5px] text-[#516276] truncate"
                >
                  {bucket.label}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Grouped Breakdown Table */}
        <div className="corner-card rounded-md bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-black/10 font-semibold text-[15px]">
            {meta.label} Summary Breakdown
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] min-w-[780px]">
              <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
                <tr>
                  <th className="py-3 px-4">{meta.bucketTitle}</th>
                  <th className="py-3 px-4 text-right">Total</th>
                  <th className="py-3 px-4 text-right">Buy</th>
                  <th className="py-3 px-4 text-right">Rent</th>
                  <th className="py-3 px-4 text-right">Pending</th>
                  <th className="py-3 px-4 text-right">Rejected</th>
                  <th className="py-3 px-4 text-right">Pending Value</th>
                  <th className="py-3 px-4 text-right">Verified Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black/[0.06]">
                {[...data.buckets].reverse().map((b) => (
                  <tr
                    key={b.key}
                    className={b.totalBookings > 0 ? "bg-white hover:bg-[#f6f0e4]" : "text-[#728194]"}
                  >
                    <td className="py-2.5 px-4 font-medium">{b.label}</td>
                    <td className="py-2.5 px-4 text-right font-semibold">{b.totalBookings}</td>
                    <td className="py-2.5 px-4 text-right">{b.buyBookings}</td>
                    <td className="py-2.5 px-4 text-right">{b.rentBookings}</td>
                    <td className="py-2.5 px-4 text-right">{b.pendingCount}</td>
                    <td className="py-2.5 px-4 text-right">{b.rejectedCount}</td>
                    <td className="py-2.5 px-4 text-right">
                      {b.pendingValue > 0 ? formatCurrency(b.pendingValue) : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-right font-semibold">
                      {b.verifiedRevenue > 0 ? formatCurrency(b.verifiedRevenue) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Booking Ledger Snapshot */}
        <div className="corner-card rounded-md bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-black/10 font-semibold text-[15px]">
            {meta.label} Booking Ledger ({data.rows.length})
          </div>
          {data.rows.length === 0 ? (
            <div className="p-10 text-center text-[#516276] text-[13px]">
              No bookings recorded in this {period} window.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] min-w-[820px]">
                <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276]">
                  <tr>
                    <th className="py-3 px-4">Request ID</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">SKU</th>
                    <th className="py-3 px-4">Qty</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Payment</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {data.rows.map((r) => (
                    <tr key={r.id} className="hover:bg-[#f6f0e4]">
                      <td className="py-2.5 px-4 font-mono">
                        <Link
                          href={`/admin/bookings/${r.id}`}
                          className="text-[#0b192c] hover:underline"
                        >
                          {r.requestCode}
                        </Link>
                      </td>
                      <td className="py-2.5 px-4">
                        <BookingTypeBadge type={r.bookingType} />
                      </td>
                      <td className="py-2.5 px-4">{r.customerName}</td>
                      <td className="py-2.5 px-4 font-mono">{r.productSku}</td>
                      <td className="py-2.5 px-4">{r.quantity}</td>
                      <td className="py-2.5 px-4">
                        <BookingStatusBadge status={r.status} />
                      </td>
                      <td className="py-2.5 px-4">
                        <PaymentStatusBadge status={r.paymentStatus} />
                      </td>
                      <td className="py-2.5 px-4 text-right font-medium">
                        {r.totalPayable !== null ? formatCurrency(r.totalPayable) : "—"}
                      </td>
                      <td className="py-2.5 px-4 text-right text-[#516276] whitespace-nowrap">
                        {formatDate(r.createdAt)}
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
