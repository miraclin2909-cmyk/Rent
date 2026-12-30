import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, CalendarClock, ArrowRight } from "lucide-react";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { getAdminOverviewData } from "@/lib/admin-overview";
import { AdminShell } from "@/components/AdminShell";
import { AdminChartsSection } from "@/components/AdminChartsSection";
import { InlineStatusSelect } from "@/components/InlineStatusSelect";
import {
  BookingTypeBadge,
  PaymentStatusBadge,
} from "@/components/StatusBadge";
import { formatCurrency, formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/dashboard");
  }

  const data = await getAdminOverviewData();

  const kpis = [
    {
      label: "Total Products",
      value: data.summary.totalProducts,
      href: "/admin/products",
    },
    {
      label: "Total Inventory",
      value: data.summary.totalInventory,
      href: "/admin/inventory",
    },
    {
      label: "Total Booking Requests",
      value: data.summary.totalBookings,
      href: "/admin/bookings",
    },
    {
      label: "Pending Requests",
      value: data.summary.pendingRequests,
      accent: true,
      href: "/admin/bookings?status=PENDING_ADMIN_VERIFICATION",
    },
    {
      label: "Approved Requests",
      value: data.summary.approvedRequests,
      href: "/admin/bookings?status=APPROVED_PAYMENT_PENDING",
    },
    {
      label: "Confirmed Bookings",
      value: data.summary.confirmedBookings,
      href: "/admin/bookings?status=CONFIRMED",
    },
    {
      label: "Pending Payments",
      value: data.summary.pendingPayments,
      href: "/admin/payments",
    },
    {
      label: "Completed Orders",
      value: data.summary.completedOrders,
      href: "/admin/bookings?status=COMPLETED",
    },
  ];

  return (
    <AdminShell
      title="Operations Dashboard"
      subtitle="Live database analytics across sales, rentals, inventory, and payments"
      actions={
        <Link
          href="/admin/bookings"
          prefetch={false}
          className="btn-primary !py-2 !px-4 !text-[13px]"
        >
          Review Requests
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      }
    >
      <div className="space-y-6">
        {/* KPI Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {kpis.map((k, idx) => (
            <Link
              key={k.label}
              href={k.href}
              prefetch={false}
              style={{ animationDelay: `${idx * 45}ms` }}
              className={`corner-card corner-card-hover rounded-md p-5 block animate-fade-up ${
                k.accent
                  ? "bg-gradient-to-br from-[#dfc18b]/25 via-[#c69c53]/15 to-white border-[#dfc18b]/40"
                  : "bg-white/95"
              }`}
            >
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#516276] font-semibold">
                {k.label}
              </p>
              <p className="text-[28px] font-semibold text-[#0b192c] mt-1">{k.value}</p>
            </Link>
          ))}
        </div>

        {/* Statistical Graphs (100% SSR-rendered live DB data) */}
        <AdminChartsSection
          charts={data.charts}
          verifiedRevenue={data.summary.verifiedRevenue}
        />

        {/* Operational Tables */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Recent Bookings with Direct Review Request buttons */}
          <div className="xl:col-span-7 corner-card rounded-md bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-black/10 flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Recent Booking Requests</h2>
              <Link
                href="/admin/bookings"
                prefetch={false}
                className="text-[12px] underline text-[#8a6526]"
              >
                Review all
              </Link>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] min-w-[680px]">
                <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276]">
                  <tr>
                    <th className="py-2.5 px-4">Request ID</th>
                    <th className="py-2.5 px-4">Customer</th>
                    <th className="py-2.5 px-4">Type</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Date</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {data.recentBookings.map((b) => (
                    <tr key={b.id} className="hover:bg-[#f6f0e4]">
                      <td className="py-3 px-4 font-mono font-medium">
                        <Link
                          href={`/admin/bookings/${b.id}`}
                          prefetch={false}
                          className="hover:underline"
                        >
                          {b.requestCode}
                        </Link>
                      </td>
                      <td className="py-3 px-4">{b.customerName}</td>
                      <td className="py-3 px-4">
                        <BookingTypeBadge type={b.bookingType} />
                      </td>
                      <td className="py-3 px-4">
                        <InlineStatusSelect
                          bookingId={b.id}
                          requestCode={b.requestCode}
                          bookingType={b.bookingType}
                          initialStatus={b.status}
                          returnTo="/admin/dashboard"
                        />
                      </td>
                      <td className="py-3 px-4 text-[#516276] whitespace-nowrap">
                        {formatDate(b.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          href={`/admin/bookings/${b.id}`}
                          prefetch={false}
                          className="btn-secondary !py-1 !px-2.5 !text-[11px] whitespace-nowrap"
                        >
                          Details
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Low Stock & Upcoming Returns */}
          <div className="xl:col-span-5 space-y-6">
            <div className="corner-card rounded-md bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[15px] font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  Low-Stock Products
                </h2>
                <Link
                  href="/admin/inventory"
                  prefetch={false}
                  className="text-[12px] underline text-[#8a6526]"
                >
                  Inventory
                </Link>
              </div>
              {data.lowStockProducts.length === 0 ? (
                <p className="text-[13px] text-[#5c6e82]">All products adequately stocked.</p>
              ) : (
                <ul className="divide-y divide-black/[0.06] text-[13px]">
                  {data.lowStockProducts.map((item) => (
                    <li key={item.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <p className="font-medium text-[#0b192c]">{item.name}</p>
                        <p className="text-[11px] font-mono text-[#5c6e82]">{item.sku}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                        {item.availableQuantity} left
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="corner-card rounded-md bg-white p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[15px] font-semibold flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#8a6526]" />
                  Upcoming Rental Returns
                </h2>
                <Link
                  href="/admin/shipments"
                  prefetch={false}
                  className="text-[12px] underline text-[#8a6526]"
                >
                  Shipments
                </Link>
              </div>
              {data.upcomingReturns.length === 0 ? (
                <p className="text-[13px] text-[#5c6e82]">No upcoming rental returns due.</p>
              ) : (
                <ul className="divide-y divide-black/[0.06] text-[13px]">
                  {data.upcomingReturns.map((r) => (
                    <li key={r.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <Link
                          href={`/admin/bookings/${r.bookingId}`}
                          prefetch={false}
                          className="font-mono font-medium hover:underline"
                        >
                          {r.requestCode}
                        </Link>
                        <p className="text-[12px] text-[#516276]">{r.customerName}</p>
                      </div>
                      <span className="text-[12px] font-medium text-[#0b192c]">
                        Due {formatDate(r.endDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* Recent Payments & Customers */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="corner-card rounded-md bg-white p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[15px] font-semibold">Recent Payments</h2>
              <Link
                href="/admin/payments"
                prefetch={false}
                className="text-[12px] underline text-[#8a6526]"
              >
                Verify payments
              </Link>
            </div>
            <ul className="divide-y divide-black/[0.06] text-[13px]">
              {data.recentPayments.map((p) => (
                <li key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-medium text-[#0b192c]">
                      {formatCurrency(p.amount)} ·{" "}
                      <Link
                        href={`/admin/bookings/${p.bookingRequestId}`}
                        prefetch={false}
                        className="hover:underline font-mono"
                      >
                        {p.requestCode}
                      </Link>
                    </p>
                    <p className="text-[11px] text-[#5c6e82]">
                      {p.customerName} · Ref: {p.transactionReference || "—"}
                    </p>
                  </div>
                  <PaymentStatusBadge status={p.status} />
                </li>
              ))}
            </ul>
          </div>

          <div className="corner-card rounded-md bg-white p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-[15px] font-semibold">Recent Customer Activity</h2>
              <Link
                href="/admin/customers"
                prefetch={false}
                className="text-[12px] underline text-[#8a6526]"
              >
                All customers
              </Link>
            </div>
            <ul className="divide-y divide-black/[0.06] text-[13px]">
              {data.recentCustomers.map((c) => (
                <li key={c.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <p className="font-medium text-[#0b192c]">{c.fullName}</p>
                    <p className="text-[11px] text-[#5c6e82]">{c.email}</p>
                  </div>
                  <span className="text-[12px] text-[#3e5268]">
                    {c._count.bookings} booking(s)
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </AdminShell>
  );
}
