import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import {
  BookingStatusBadge,
  BookingTypeBadge,
  PaymentStatusBadge,
} from "@/components/StatusBadge";
import { SHIPMENT_STATUS_LABELS, formatDate } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AdminShipmentsPage() {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/shipments");
  }

  const [shipments, orders] = await Promise.all([
    prisma.shipment.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        bookingRequest: {
          select: {
            id: true,
            requestCode: true,
            bookingType: true,
            customerName: true,
            city: true,
            state: true,
            rentalDetail: { select: { endDate: true } },
          },
        },
      },
    }),
    prisma.bookingRequest.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        items: {
          include: {
            product: { select: { sku: true, name: true } },
          },
        },
        rentalDetail: { select: { startDate: true, endDate: true, rentalStatus: true } },
        shipment: true,
      },
    }),
  ]);

  const dispatchedCount = shipments.filter((s) =>
    ["SHIPPED", "OUT_FOR_DELIVERY", "SCHEDULED_INSTALLATION", "RENTAL_ACTIVE"].includes(s.status)
  ).length;
  const completedCount = orders.filter((o) =>
    ["DELIVERED", "RETURNED", "COMPLETED"].includes(o.status)
  ).length;
  const pendingCount = orders.filter((o) =>
    [
      "PENDING_ADMIN_VERIFICATION",
      "APPROVED_PAYMENT_PENDING",
      "PAYMENT_SUBMITTED",
      "PAYMENT_UNDER_VERIFICATION",
    ].includes(o.status)
  ).length;

  return (
    <AdminShell
      title="Shipments & Orders Tracking"
      subtitle="Monitor every customer order stage, dispatch partner, tracking ID, and rental return schedule"
    >
      <div className="space-y-6">
        {/* KPI Summary */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="corner-card rounded-md bg-white p-4">
            <p className="text-[11px] uppercase tracking-wider text-[#516276] font-semibold">
              Tracked Orders
            </p>
            <p className="text-[26px] font-semibold text-[#0b192c] mt-1">{orders.length}</p>
          </div>
          <div className="corner-card rounded-md bg-indigo-50 border border-indigo-200 p-4">
            <p className="text-[11px] uppercase tracking-wider text-indigo-800 font-semibold">
              Active Shipments
            </p>
            <p className="text-[26px] font-semibold text-indigo-950 mt-1">{dispatchedCount}</p>
          </div>
          <div className="corner-card rounded-md bg-amber-50 border border-amber-200 p-4">
            <p className="text-[11px] uppercase tracking-wider text-amber-800 font-semibold">
              Pre-Dispatch Orders
            </p>
            <p className="text-[26px] font-semibold text-amber-950 mt-1">{pendingCount}</p>
          </div>
          <div className="corner-card rounded-md bg-emerald-50 border border-emerald-200 p-4">
            <p className="text-[11px] uppercase tracking-wider text-emerald-800 font-semibold">
              Delivered / Completed
            </p>
            <p className="text-[26px] font-semibold text-emerald-950 mt-1">{completedCount}</p>
          </div>
        </div>

        {/* Active Shipment Dispatches */}
        {shipments.length > 0 && (
          <div className="corner-card rounded-md bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-black/10">
              <h2 className="text-[15px] font-semibold text-[#0b192c]">
                Active Dispatch &amp; Tracking Numbers ({shipments.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] min-w-[820px]">
                <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
                  <tr>
                    <th className="py-3 px-4">Order ID</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Shipping Partner</th>
                    <th className="py-3 px-4">Tracking #</th>
                    <th className="py-3 px-4">Expected / Return</th>
                    <th className="py-3 px-4">Shipment Status</th>
                    <th className="py-3 px-4 text-right">Manage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {shipments.map((s) => (
                    <tr key={s.id} className="hover:bg-[#f6f0e4]">
                      <td className="py-3 px-4 font-mono font-medium">
                        <Link
                          href={`/admin/bookings/${s.bookingRequest.id}`}
                          className="hover:underline"
                        >
                          {s.bookingRequest.requestCode}
                        </Link>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium">{s.bookingRequest.customerName}</p>
                        <p className="text-[11px] text-[#5c6e82]">
                          {s.bookingRequest.city}, {s.bookingRequest.state}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <BookingTypeBadge type={s.bookingRequest.bookingType} />
                      </td>
                      <td className="py-3 px-4">{s.shippingPartner || "—"}</td>
                      <td className="py-3 px-4 font-mono">{s.trackingNumber || "—"}</td>
                      <td className="py-3 px-4 text-[#3e5268]">
                        {s.bookingRequest.rentalDetail
                          ? `Return ${formatDate(s.bookingRequest.rentalDetail.endDate)}`
                          : formatDate(s.expectedDeliveryDate)}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-indigo-50 text-indigo-800 border border-indigo-200">
                          {SHIPMENT_STATUS_LABELS[s.status]}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Link
                          href={`/admin/bookings/${s.bookingRequest.id}`}
                          className="btn-secondary !py-1.5 !px-3.5 !text-[12px]"
                        >
                          Update
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Full Orders Tracking Table */}
        <div className="corner-card rounded-md bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-black/10">
            <h2 className="text-[15px] font-semibold text-[#0b192c]">
              All Orders Tracking ({orders.length})
            </h2>
            <p className="text-[12px] text-[#516276]">
              Live lifecycle tracking for every purchase and rental booking
            </p>
          </div>
          {orders.length === 0 ? (
            <div className="p-12 text-center text-[#516276]">
              No customer orders recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] min-w-[960px]">
                <thead className="bg-[#f6f0e4] text-[11px] uppercase tracking-wider text-[#516276] border-b border-black/10">
                  <tr>
                    <th className="py-3 px-4">Order ID</th>
                    <th className="py-3 px-4">Customer / Destination</th>
                    <th className="py-3 px-4">Product (Qty)</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Order Stage</th>
                    <th className="py-3 px-4">Payment</th>
                    <th className="py-3 px-4">Tracking / Partner</th>
                    <th className="py-3 px-4">Schedule</th>
                    <th className="py-3 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {orders.map((o) => {
                    const first = o.items[0];
                    const totalQty = o.items.reduce((s, i) => s + i.quantity, 0);
                    return (
                      <tr key={o.id} className="hover:bg-[#f6f0e4]">
                        <td className="py-3 px-4 font-mono font-medium">
                          <Link
                            href={`/admin/bookings/${o.id}`}
                            className="hover:underline"
                          >
                            {o.requestCode}
                          </Link>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium text-[#0b192c]">{o.customerName}</p>
                          <p className="text-[11px] text-[#5c6e82]">
                            {o.city}, {o.state}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-medium">
                            {first?.product.sku ?? "—"} · Qty {totalQty}
                          </p>
                          <p className="text-[11px] text-[#5c6e82]">
                            {first?.product.name ?? "<PRODUCT_NAME>"}
                          </p>
                        </td>
                        <td className="py-3 px-4">
                          <BookingTypeBadge type={o.bookingType} />
                        </td>
                        <td className="py-3 px-4">
                          <BookingStatusBadge status={o.status} />
                          {o.shipment && (
                            <p className="text-[10.5px] text-indigo-700 mt-1 font-medium">
                              {SHIPMENT_STATUS_LABELS[o.shipment.status]}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <PaymentStatusBadge status={o.paymentStatus} />
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-[12px]">
                            {o.shipment?.shippingPartner || "Not dispatched"}
                          </p>
                          <p className="text-[11px] font-mono text-[#5c6e82]">
                            {o.shipment?.trackingNumber || "—"}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-[#3e5268] whitespace-nowrap text-[12px]">
                          {o.rentalDetail
                            ? `${formatDate(o.rentalDetail.startDate)} → ${formatDate(
                                o.rentalDetail.endDate
                              )}`
                            : o.shipment?.expectedDeliveryDate
                            ? `ETA ${formatDate(o.shipment.expectedDeliveryDate)}`
                            : formatDate(o.createdAt)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Link
                            href={`/admin/bookings/${o.id}`}
                            className="btn-secondary !py-1.5 !px-3 !text-[12px]"
                          >
                            Track
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </AdminShell>
  );
}
