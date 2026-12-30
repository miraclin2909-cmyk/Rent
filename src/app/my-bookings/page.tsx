import { redirect } from "next/navigation";
import { ArrowRight, Eye, PackageOpen } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DocumentDownloadButton } from "@/components/DocumentDownloadButton";
import {
  BookingStatusBadge,
  BookingTypeBadge,
  PaymentStatusBadge,
} from "@/components/StatusBadge";
import { formatCurrency, formatDate } from "@/lib/format";
import { calculatePaymentSummary } from "@/lib/payment-options";

export const dynamic = "force-dynamic";

export default async function MyBookingsPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/my-bookings");
  }

  const bookings = await prisma.bookingRequest.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: "desc" },
    include: {
      items: {
        include: {
          product: {
            select: {
              sku: true,
              name: true,
              images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
            },
          },
        },
      },
      rentalDetail: { select: { startDate: true, endDate: true, durationDays: true } },
      quotation: { select: { totalPayable: true } },
      payments: { orderBy: { createdAt: "desc" }, select: { amount: true, status: true } },
    },
  });

  const summary = {
    total: bookings.length,
    pending: bookings.filter((b) => b.status === "PENDING_ADMIN_VERIFICATION").length,
    approved: bookings.filter((b) =>
      ["APPROVED_PAYMENT_PENDING", "PAYMENT_SUBMITTED", "PAYMENT_UNDER_VERIFICATION"].includes(
        b.status
      )
    ).length,
    confirmed: bookings.filter((b) =>
      ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "RENTAL_ACTIVE"].includes(b.status)
    ).length,
    completed: bookings.filter((b) => b.status === "COMPLETED").length,
  };

  const cards = [
    { label: "Total Requests", value: summary.total },
    { label: "Pending Verification", value: summary.pending },
    { label: "Approved / Pay Pending", value: summary.approved },
    { label: "Confirmed / Active", value: summary.confirmed },
    { label: "Completed", value: summary.completed },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-[12px] uppercase tracking-[0.14em] text-[#136c45] font-semibold mb-1.5">
              Customer Account Dashboard
            </p>
            <h1 className="text-[32px] font-semibold text-[#0b2e22]">My Bookings</h1>
            <p className="text-[14px] text-[#3d594c] mt-1">
              Signed in as <strong>{session.fullName}</strong> ({session.email})
            </p>
          </div>
          <a href="/products" className="btn-primary !py-2.5 no-underline">
            Browse Products
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          {cards.map((c) => (
            <div key={c.label} className="corner-card rounded-md p-5 bg-white">
              <p className="text-[11px] uppercase tracking-[0.08em] text-[#5b7669] font-semibold">
                {c.label}
              </p>
              <p className="text-[28px] font-semibold text-[#0b2e22] mt-1.5">{c.value}</p>
            </div>
          ))}
        </div>

        {/* Table */}
        <div className="corner-card rounded-md bg-white overflow-hidden">
          <div className="px-6 py-4 border-b border-black/10 flex items-center justify-between">
            <h2 className="text-[16px] font-semibold text-[#0b2e22]">Booking Requests</h2>
            <span className="text-[12px] text-[#5b7669]">{bookings.length} record(s)</span>
          </div>

          {bookings.length === 0 ? (
            <div className="p-14 text-center">
              <PackageOpen className="w-10 h-10 text-[#6c8779] mx-auto mb-3" />
              <p className="text-[16px] font-semibold text-[#0b2e22]">No bookings yet</p>
              <p className="text-[14px] text-[#3d594c] mt-1 mb-5">
                Explore the catalogue to submit your first purchase or rental request.
              </p>
              <a href="/products" className="btn-primary no-underline">
                Explore Products
              </a>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead>
                  <tr className="border-b border-black/10 bg-[#f2f7f4] text-[11px] uppercase tracking-[0.08em] text-[#4c695b]">
                    <th className="py-3 px-4 font-semibold">Request ID</th>
                    <th className="py-3 px-4 font-semibold">Product</th>
                    <th className="py-3 px-4 font-semibold">Type</th>
                    <th className="py-3 px-4 font-semibold">Request Date</th>
                    <th className="py-3 px-4 font-semibold">Rental Period</th>
                    <th className="py-3 px-4 font-semibold">Amount</th>
                    <th className="py-3 px-4 font-semibold">Booking Status</th>
                    <th className="py-3 px-4 font-semibold">Payment Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06] text-[13px]">
                  {bookings.map((b) => {
                    const item = b.items[0];
                    const paySum = calculatePaymentSummary(
                      b.quotation ? Number(b.quotation.totalPayable) : 0,
                      b.payments.map((p) => ({ amount: Number(p.amount), status: p.status }))
                    );
                    const latestNonAwaiting = b.payments.find(
                      (p) => p.status !== "AWAITING_PAYMENT"
                    );
                    const latestRejected = latestNonAwaiting?.status === "PAYMENT_REJECTED";
                    const displayPayStatus =
                      latestRejected && paySum.verifiedPaid === 0
                        ? "PAYMENT_REJECTED"
                        : b.paymentStatus;
                    return (
                      <tr key={b.id} className="hover:bg-[#f2f7f4]/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-medium text-[#0b2e22]">
                          <a href={`/my-bookings/${b.id}`} className="hover:underline">
                            {b.requestCode}
                          </a>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={item?.product.images[0]?.url || "/images/product-1.jpg"}
                              alt=""
                              className="w-10 h-8 object-cover rounded border border-black/10"
                            />
                            <div>
                              <p className="font-medium text-[#0b2e22]">
                                {item?.product.name ?? "<PRODUCT_NAME>"}
                              </p>
                              <p className="text-[11px] text-[#5b7669]">
                                {item?.product.sku} · Qty{" "}
                                {b.items.reduce((s, i) => s + i.quantity, 0)}
                                {b.items.length > 1 ? ` (+${b.items.length - 1} more)` : ""}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <BookingTypeBadge type={b.bookingType} />
                        </td>
                        <td className="py-3.5 px-4 text-[#3d594c]">{formatDate(b.createdAt)}</td>
                        <td className="py-3.5 px-4 text-[#3d594c]">
                          {b.rentalDetail
                            ? `${formatDate(b.rentalDetail.startDate)} → ${formatDate(
                                b.rentalDetail.endDate
                              )}`
                            : "—"}
                        </td>
                        <td className="py-3.5 px-4 font-medium text-[#0b2e22]">
                          {b.quotation
                            ? formatCurrency(Number(b.quotation.totalPayable))
                            : "Pending Quote"}
                        </td>
                        <td className="py-3.5 px-4">
                          <BookingStatusBadge status={b.status} />
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-col items-start gap-1">
                            <PaymentStatusBadge status={displayPayStatus} />
                            {latestRejected && paySum.verifiedPaid > 0 && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap bg-red-50 text-red-800 border-red-200">
                                Balance Rejected
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <a
                              href={`/my-bookings/${b.id}`}
                              className="btn-secondary !py-1.5 !px-3 !text-[12px] no-underline whitespace-nowrap"
                            >
                              Preview Details
                            </a>
                            {paySum.verifiedPaid > 0 && (
                              <>
                                <a
                                  href={`/my-bookings/${encodeURIComponent(b.id)}/bill`}
                                  className="inline-flex items-center gap-1 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-[12px] font-medium no-underline whitespace-nowrap transition-colors"
                                  title={
                                    paySum.isFullyPaid
                                      ? "Preview Final Bill / Tax Invoice"
                                      : "Preview Advance Payment Bill"
                                  }
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Preview Bill
                                </a>
                                <DocumentDownloadButton
                                  pdfUrl={`/api/bookings/${encodeURIComponent(b.id)}/bill?download=1`}
                                  fallbackHref={`/api/bookings/${encodeURIComponent(b.id)}/bill?format=html`}
                                  filename={`INV-${b.requestCode}.pdf`}
                                  label="PDF"
                                  iconSize="w-3.5 h-3.5"
                                  className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 px-2.5 py-1.5 text-[12px] font-medium no-underline whitespace-nowrap transition-colors"
                                />
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
