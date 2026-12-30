import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertTriangle, Search } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import { formatCurrency, formatDate } from "@/lib/format";
import { isCollectionUsingFallback } from "@/lib/firestore-prisma";

export const dynamic = "force-dynamic";

export default async function AdminCustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/customers");
  }

  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const customers = await prisma.user.findMany({
    where: {
      role: { name: "CUSTOMER" },
      ...(q
        ? {
            OR: [
              { fullName: { contains: q, mode: "insensitive" } },
              { email: { contains: q, mode: "insensitive" } },
              { companyName: { contains: q, mode: "insensitive" } },
              { phone: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      companyName: true,
      isActive: true,
      createdAt: true,
      bookings: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          requestCode: true,
          bookingType: true,
          paymentStatus: true,
          payments: {
            where: { status: "PAYMENT_VERIFIED" },
            select: { amount: true },
          },
          quotation: { select: { totalPayable: true } },
        },
      },
    },
  });

  const usingFallback = isCollectionUsingFallback("user");

  const formatted = customers.map((c) => {
    const buyCount = c.bookings.filter((b) => b.bookingType === "BUY").length;
    const rentCount = c.bookings.filter((b) => b.bookingType === "RENT").length;
    const verifiedSpend = c.bookings.reduce((sum, b) => {
      const paidFromPayments = b.payments.reduce((ps, p) => ps + Number(p.amount), 0);
      if (paidFromPayments > 0) return sum + paidFromPayments;
      if (b.paymentStatus === "PAYMENT_VERIFIED" && b.quotation) {
        return sum + Number(b.quotation.totalPayable);
      }
      return sum;
    }, 0);
    return {
      ...c,
      totalBookings: c.bookings.length,
      buyCount,
      rentCount,
      verifiedSpend,
      latestBooking: c.bookings[0] ?? null,
    };
  });

  const totalBookings = formatted.reduce((s, c) => s + c.totalBookings, 0);
  const totalSpend = formatted.reduce((s, c) => s + c.verifiedSpend, 0);
  const activeCount = formatted.filter((c) => c.totalBookings > 0).length;

  return (
    <AdminShell
      title="Customers"
      subtitle="Registered customer directory with booking history and verified spend"
    >
      <div className="space-y-6">
        {usingFallback && (
          <div
            role="alert"
            className="rounded-md border border-amber-300 bg-amber-50 p-4 text-[13px] text-amber-950 flex items-start gap-2.5"
          >
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Live customer sync temporarily paused</p>
              <p className="mt-0.5 text-amber-900">
                The free-tier Firestore daily read quota has been reached. Recently registered
                customer accounts remain safely saved in Firestore and will reappear automatically
                after the daily reset (08:00 UTC / 01:30 PM IST).
              </p>
            </div>
          </div>
        )}

        {/* KPI Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="corner-card rounded-md bg-white p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
              Total Customers
            </p>
            <p className="text-[26px] font-semibold text-[#0b192c] mt-1">{formatted.length}</p>
          </div>
          <div className="corner-card rounded-md bg-white p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
              With Bookings
            </p>
            <p className="text-[26px] font-semibold text-emerald-700 mt-1">{activeCount}</p>
          </div>
          <div className="corner-card rounded-md bg-white p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
              Total Customer Bookings
            </p>
            <p className="text-[26px] font-semibold text-[#0b192c] mt-1">{totalBookings}</p>
          </div>
          <div className="corner-card rounded-md bg-[#dfc18b]/15 p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#8a6526] font-semibold">
              Verified Spend
            </p>
            <p className="text-[24px] font-semibold text-[#0b192c] mt-1">
              {formatCurrency(totalSpend)}
            </p>
          </div>
        </div>

        {/* Native GET Search */}
        <form
          method="GET"
          action="/admin/customers"
          className="corner-card rounded-md bg-white p-4 flex flex-wrap gap-3 items-center"
        >
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#5c6e82] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              name="q"
              defaultValue={q}
              placeholder="Search customer name, email, phone, or company..."
              className="input-field !pl-9"
            />
          </div>
          <button type="submit" className="btn-primary !py-2 !px-4">
            Search
          </button>
          {q && (
            <a href="/admin/customers" className="btn-secondary !py-2 !px-4">
              Clear
            </a>
          )}
        </form>

        {/* Customer Directory Table */}
        <div className="corner-card rounded-md bg-white overflow-hidden">
          {formatted.length === 0 ? (
            <div className="p-12 text-center text-[#516276]">
              {q ? "No customers match your search." : "No customers registered yet."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] min-w-[840px]">
                <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
                  <tr>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Organization</th>
                    <th className="py-3 px-4">Bookings</th>
                    <th className="py-3 px-4">Latest Order</th>
                    <th className="py-3 px-4">Verified Spend</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Joined</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {formatted.map((c) => (
                    <tr key={c.id} className="hover:bg-[#f6f0e4]">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0b192c]">{c.fullName}</p>
                        <p className="text-[12px] text-[#5c6e82]">{c.email}</p>
                      </td>
                      <td className="py-3 px-4 text-[#3e5268]">{c.phone || "—"}</td>
                      <td className="py-3 px-4 text-[#3e5268]">{c.companyName || "—"}</td>
                      <td className="py-3 px-4">
                        <span className="font-semibold">{c.totalBookings}</span>{" "}
                        <span className="text-[12px] text-[#516276]">
                          ({c.buyCount} buy · {c.rentCount} rent)
                        </span>
                      </td>
                      <td className="py-3 px-4 font-mono text-[12px]">
                        {c.latestBooking ? (
                          <Link
                            href={`/admin/bookings/${c.latestBooking.id}`}
                            className="text-[#8a6526] hover:underline"
                          >
                            {c.latestBooking.requestCode}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-4 font-semibold">
                        {formatCurrency(c.verifiedSpend)}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            c.isActive
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-neutral-100 text-neutral-600 border-neutral-200"
                          }`}
                        >
                          {c.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-[#516276] whitespace-nowrap">
                        {formatDate(c.createdAt)}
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
