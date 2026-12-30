import { redirect, notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Clock, FileText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getSession, isAdminRole } from "@/lib/auth";
import { getAllSettings } from "@/lib/settings";
import { calculatePaymentSummary } from "@/lib/payment-options";
import { formatCurrency, formatDate } from "@/lib/format";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PrintButton } from "@/components/PrintButton";
import { DocumentDownloadButton } from "@/components/DocumentDownloadButton";

export const dynamic = "force-dynamic";

export default async function BookingBillPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [customerSession, adminSession] = await Promise.all([
    getSession().catch(() => null),
    getAdminSession().catch(() => null),
  ]);
  const { id } = await params;
  const sp = await searchParams;
  const paymentId = typeof sp.paymentId === "string" ? sp.paymentId.trim() : null;

  if (!customerSession && !adminSession) {
    redirect(`/login?next=${encodeURIComponent(`/my-bookings/${id}/bill`)}`);
  }

  const booking = await prisma.bookingRequest.findFirst({
    where: { OR: [{ id }, { requestCode: id }] },
    include: {
      items: { include: { product: { select: { sku: true, name: true } } } },
      rentalDetail: true,
      quotation: true,
      payments: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!booking) {
    notFound();
  }

  const isAuthorized = Boolean(
    (adminSession && isAdminRole(adminSession.role)) ||
      (customerSession &&
        (booking.userId === customerSession.userId || isAdminRole(customerSession.role)))
  );
  if (!isAuthorized) {
    notFound();
  }

  const { company } = await getAllSettings();
  const backHref =
    adminSession && isAdminRole(adminSession.role) && !(customerSession && booking.userId === customerSession.userId)
      ? `/admin/bookings/${booking.id}`
      : `/my-bookings/${booking.id}`;

  const allVerified = booking.payments.filter((p) => p.status === "PAYMENT_VERIFIED");
  const filteredVerified = paymentId
    ? allVerified.filter((p) => p.id === paymentId)
    : allVerified;

  if (!booking.quotation || filteredVerified.length === 0) {
    return (
      <div className="min-h-screen flex flex-col">
        <Navbar />
        <main className="flex-1 mx-auto w-full max-w-[780px] px-4 py-14 space-y-5">
          <a
            href={backHref}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2b4b3d] hover:text-[#0b2e22] no-underline"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Booking
          </a>
          <div className="corner-card rounded-md bg-white p-10 text-center space-y-3">
            <Clock className="w-10 h-10 text-amber-600 mx-auto" />
            <h1 className="text-[22px] font-semibold text-[#0b2e22]">
              Bill Available After Payment Verification
            </h1>
            <p className="text-[14px] text-[#3d594c] max-w-md mx-auto">
              Your downloadable invoice/bill for <strong>{booking.requestCode}</strong> will be
              generated automatically once your payment is verified by an administrator.
            </p>
            <a href={backHref} className="btn-primary no-underline mt-2 inline-flex">
              Return to Booking
            </a>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const summary = calculatePaymentSummary(
    Number(booking.quotation.totalPayable),
    booking.payments.map((p) => ({ amount: Number(p.amount), status: p.status }))
  );

  const isSingle = Boolean(paymentId);
  const receiptIdx = isSingle
    ? Math.max(1, allVerified.findIndex((p) => p.id === paymentId) + 1)
    : 0;
  const invoiceNumber = isSingle
    ? `RCP-${booking.requestCode}-${receiptIdx}`
    : `INV-${booking.requestCode}`;
  const latestDate =
    filteredVerified[filteredVerified.length - 1]?.verifiedAt ??
    filteredVerified[filteredVerified.length - 1]?.updatedAt ??
    new Date();

  const downloadHref = `/api/bookings/${encodeURIComponent(booking.id)}/bill?download=1${
    paymentId ? `&paymentId=${encodeURIComponent(paymentId)}` : ""
  }`;
  const htmlSheetHref = `/api/bookings/${encodeURIComponent(booking.id)}/bill?format=html${
    paymentId ? `&paymentId=${encodeURIComponent(paymentId)}` : ""
  }`;
  const pdfFilename = `${invoiceNumber.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`;

  return (
    <div className="min-h-screen flex flex-col print:bg-white">
      <div className="print:hidden">
        <Navbar />
      </div>
      <main className="flex-1 mx-auto w-full max-w-[920px] px-4 sm:px-6 py-10 print:p-0 print:max-w-none space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
          <a
            href={backHref}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2b4b3d] hover:text-[#0b2e22] no-underline py-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Booking
          </a>
          <div className="flex flex-wrap items-start gap-2.5">
            {isSingle && (
              <a
                href={`/my-bookings/${encodeURIComponent(booking.id)}/bill`}
                className="btn-secondary !py-2 !px-3.5 !text-[13px] no-underline"
              >
                View Full Bill
              </a>
            )}
            <a
              href={htmlSheetHref}
              className="btn-secondary !py-2 !px-3.5 !text-[13px] no-underline"
            >
              <FileText className="w-4 h-4" />
              Printable Sheet (A4)
            </a>
            <PrintButton label="Print / Save PDF" />
            <DocumentDownloadButton
              pdfUrl={downloadHref}
              fallbackHref={htmlSheetHref}
              filename={pdfFilename}
              label="Download Bill (PDF)"
              showStatusHint={true}
            />
          </div>
        </div>

        <article className="bg-white border border-black/15 rounded-md overflow-hidden shadow-sm print:shadow-none print:border-0 print:rounded-none">
          <header className="bg-[#0b2e22] text-white px-7 py-7 border-b-4 border-[#5fd194] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div>
              <p className="text-[32px] font-extrabold tracking-tight leading-none text-white">
                Rent
              </p>
              <p className="text-[13px] text-white/75 mt-1.5">{company.tagline}</p>
            </div>
            <div className="sm:text-right space-y-1.5">
              <p className="text-[16px] font-bold tracking-wide text-[#5fd194]">
                {isSingle
                  ? "PAYMENT RECEIPT"
                  : summary.isFullyPaid
                  ? "TAX INVOICE / BILL"
                  : "ADVANCE PAYMENT BILL"}
              </p>
              <p className="font-mono text-[12.5px] text-white/90">
                Invoice: {invoiceNumber}
              </p>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded ${
                  summary.isFullyPaid
                    ? "bg-emerald-600 text-white"
                    : "bg-amber-600 text-white"
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                {summary.isFullyPaid ? "Paid in Full" : "Partially Paid"}
              </span>
            </div>
          </header>

          <div className="p-7 space-y-7">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-[13px]">
              <div className="space-y-1">
                <p className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#136c45]">
                  Sold / Supplied By
                </p>
                <p className="font-semibold text-[#0b2e22] text-[15px]">{company.brandName}</p>
                <p className="text-[#3d594c]">{company.address}</p>
                <p className="text-[#3d594c]">Email: {company.email}</p>
                <p className="text-[#3d594c]">Phone: {company.phone}</p>
              </div>
              <div className="space-y-1 sm:text-right">
                <p className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#136c45]">
                  Bill To
                </p>
                <p className="font-semibold text-[#0b2e22] text-[15px]">
                  {booking.customerName}
                </p>
                <p className="text-[#3d594c]">
                  {booking.deliveryAddress}, {booking.city}, {booking.state}{" "}
                  {booking.postalCode}
                </p>
                <p className="text-[#3d594c]">{booking.customerEmail}</p>
                <p className="text-[#3d594c]">{booking.customerPhone}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#f2f7f4] border border-black/10 rounded-md p-4 text-[12.5px]">
              <div>
                <p className="text-[10.5px] uppercase tracking-wider text-[#5b7669] font-semibold">
                  Request ID
                </p>
                <p className="font-mono font-semibold text-[#0b2e22] mt-0.5">
                  {booking.requestCode}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wider text-[#5b7669] font-semibold">
                  Order Type
                </p>
                <p className="font-semibold text-[#0b2e22] mt-0.5">
                  {booking.bookingType === "RENT" ? "Equipment Rental" : "Purchase"}
                </p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wider text-[#5b7669] font-semibold">
                  Issue Date
                </p>
                <p className="font-semibold text-[#0b2e22] mt-0.5">{formatDate(latestDate)}</p>
              </div>
              <div>
                <p className="text-[10.5px] uppercase tracking-wider text-[#5b7669] font-semibold">
                  {booking.rentalDetail ? "Rental Period" : "Payment Status"}
                </p>
                <p className="font-semibold text-[#0b2e22] mt-0.5">
                  {booking.rentalDetail
                    ? `${formatDate(booking.rentalDetail.startDate)} – ${formatDate(
                        booking.rentalDetail.endDate
                      )}`
                    : summary.isFullyPaid
                    ? "Verified (Full)"
                    : "Advance Verified"}
                </p>
              </div>
            </div>

            {/* Items */}
            <div className="overflow-x-auto border border-black/10 rounded-md">
              <table className="w-full text-left border-collapse text-[13px]">
                <thead>
                  <tr className="bg-[#f2f7f4] border-b border-black/10 text-[11px] uppercase tracking-[0.08em] text-[#4c695b]">
                    <th className="py-3 px-4 font-semibold">Description / SKU</th>
                    <th className="py-3 px-3 font-semibold">Qty</th>
                    <th className="py-3 px-3 font-semibold text-right">Unit Rate</th>
                    <th className="py-3 px-3 font-semibold text-right">Deposit</th>
                    <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/[0.06]">
                  {booking.items.map((item) => (
                    <tr key={item.id}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#0b2e22]">{item.product.name}</p>
                        <p className="text-[11.5px] font-mono text-[#5b7669]">
                          {item.product.sku}
                        </p>
                      </td>
                      <td className="py-3 px-3">{item.quantity}</td>
                      <td className="py-3 px-3 text-right">
                        {formatCurrency(item.unitPrice !== null ? Number(item.unitPrice) : null)}
                      </td>
                      <td className="py-3 px-3 text-right text-[#4c695b]">
                        {item.securityDeposit && Number(item.securityDeposit) > 0
                          ? formatCurrency(Number(item.securityDeposit))
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-[#0b2e22]">
                        {formatCurrency(item.lineTotal !== null ? Number(item.lineTotal) : null)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Balance */}
            <div className="flex justify-end">
              <dl className="w-full max-w-sm space-y-2 text-[13.5px]">
                <div className="flex justify-between">
                  <dt className="text-[#3d594c]">Subtotal</dt>
                  <dd className="font-semibold">
                    {formatCurrency(Number(booking.quotation.subtotal))}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#3d594c]">Tax / GST</dt>
                  <dd className="font-semibold">
                    {formatCurrency(Number(booking.quotation.taxAmount))}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#3d594c]">Delivery Charge</dt>
                  <dd className="font-semibold">
                    {formatCurrency(Number(booking.quotation.deliveryCharge))}
                  </dd>
                </div>
                {Number(booking.quotation.securityDeposit) > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-[#3d594c]">Security Deposit (Refundable)</dt>
                    <dd className="font-semibold">
                      {formatCurrency(Number(booking.quotation.securityDeposit))}
                    </dd>
                  </div>
                )}
                {Number(booking.quotation.discountAmount) > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <dt>Discount</dt>
                    <dd className="font-semibold">
                      -{formatCurrency(Number(booking.quotation.discountAmount))}
                    </dd>
                  </div>
                )}
                <div className="flex justify-between border-t border-black/15 pt-2.5 text-[15px] font-bold text-[#0b2e22]">
                  <dt>Total Invoice Amount</dt>
                  <dd>{formatCurrency(Number(booking.quotation.totalPayable))}</dd>
                </div>
                <div
                  className={`rounded-md border p-3.5 space-y-1.5 mt-2 ${
                    summary.isFullyPaid
                      ? "bg-emerald-50 border-emerald-200"
                      : "bg-amber-50 border-amber-200"
                  }`}
                >
                  <div className="flex justify-between text-emerald-800 font-semibold">
                    <dt>Verified Amount Paid</dt>
                    <dd>{formatCurrency(summary.verifiedPaid)}</dd>
                  </div>
                  <div
                    className={`flex justify-between font-bold ${
                      summary.remainingBalance > 0 ? "text-amber-900" : "text-emerald-800"
                    }`}
                  >
                    <dt>
                      {summary.remainingBalance > 0 ? "Remaining Balance Due" : "Balance Due"}
                    </dt>
                    <dd>{formatCurrency(summary.remainingBalance)}</dd>
                  </div>
                </div>
              </dl>
            </div>

            {/* Verified Payments Ledger */}
            <div className="space-y-2.5">
              <h2 className="text-[12px] uppercase tracking-[0.1em] font-semibold text-[#0b2e22]">
                Verified Payment Records
              </h2>
              <div className="overflow-x-auto border border-black/10 rounded-md">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#f2f7f4] border-b border-black/10 text-[11px] uppercase tracking-[0.08em] text-[#4c695b]">
                      <th className="py-2.5 px-4 font-semibold">Date</th>
                      <th className="py-2.5 px-3 font-semibold">Method</th>
                      <th className="py-2.5 px-3 font-semibold">Transaction Ref</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Amount Paid</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {filteredVerified.map((p) => (
                      <tr key={p.id}>
                        <td className="py-2.5 px-4 text-[#2b4b3d]">
                          {formatDate(p.verifiedAt ?? p.createdAt)}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[#0b2e22]">
                          {p.method.replace(/_/g, " ")}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[12px] text-[#2b4b3d]">
                          {p.transactionReference || "—"}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-emerald-800">
                          {formatCurrency(Number(p.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <footer className="border-t border-black/10 pt-4 text-[12px] text-[#4c695b] space-y-1">
              <p>
                This is a computer-generated invoice/receipt verified by the administrator. No
                physical signature is required.
              </p>
              {!summary.isFullyPaid && (
                <p className="text-amber-800">
                  Settle the remaining balance from your booking page to receive your final
                  Paid-in-Full Tax Invoice.
                </p>
              )}
              <p className="text-[#6c8779] pt-1">
                {company.brandName} · {company.email} · {company.phone}
              </p>
            </footer>
          </div>
        </article>
      </main>
      <div className="print:hidden">
        <Footer />
      </div>
    </div>
  );
}
