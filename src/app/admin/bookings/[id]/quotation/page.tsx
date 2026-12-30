import { redirect } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import { PrintButton } from "@/components/PrintButton";
import { DocumentDownloadButton } from "@/components/DocumentDownloadButton";
import { loadQuotationFromParams } from "@/lib/quotation-loader";
import { formatCurrency, formatDate } from "@/lib/format";
import { TERMS_AND_CONDITIONS_LINES, TERMS_AND_CONDITIONS_TITLE } from "@/lib/terms";

export const dynamic = "force-dynamic";

export default async function AdminBookingQuotationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect(`/admin/login?next=${encodeURIComponent(`/admin/bookings/${id}/quotation`)}`);
  }

  const loaded = await loadQuotationFromParams({ bookingId: id, from: "admin" });
  const backHref = `/admin/bookings/${encodeURIComponent(id)}`;

  return (
    <AdminShell
      title={loaded.data ? `Quotation ${loaded.data.referenceCode}` : "Quotation Preview"}
      subtitle="Administrator quotation preview — stays inside the Admin Portal"
    >
      <div className="space-y-5 max-w-[960px]">
        <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
          <a
            href={backHref}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#3e5268] hover:text-[#0b192c] no-underline py-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Booking
          </a>
          {loaded.data && (
            <div className="flex flex-wrap items-start gap-2.5">
              <a
                href={`/api/quotation/preview?${loaded.downloadQuery}&format=html&from=admin`}
                className="btn-secondary !py-2 !px-3.5 !text-[13px] no-underline"
              >
                <FileText className="w-4 h-4" />
                Printable Sheet (A4)
              </a>
              <PrintButton label="Print / Save PDF" />
              <DocumentDownloadButton
                pdfUrl={`/api/quotation/preview?${loaded.downloadQuery}&download=1&from=admin`}
                fallbackHref={`/api/quotation/preview?${loaded.downloadQuery}&format=html&from=admin`}
                filename={`${loaded.data.referenceCode.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`}
                label="Download Quotation (PDF)"
                showStatusHint={true}
              />
            </div>
          )}
        </div>

        {loaded.error || !loaded.data ? (
          <div className="corner-card rounded-md bg-white p-10 text-center space-y-3">
            <FileText className="w-9 h-9 text-[#5c6e82] mx-auto" />
            <h2 className="text-[20px] font-semibold text-[#0b192c]">Quotation Unavailable</h2>
            <p className="text-[14px] text-[#3e5268]">
              {loaded.error?.message ?? "Unable to load quotation."}
            </p>
            <a href={backHref} className="btn-primary no-underline mt-2 inline-flex">
              Back to Booking
            </a>
          </div>
        ) : (
          <article className="bg-white border border-black/15 rounded-md overflow-hidden shadow-sm print:shadow-none print:border-0 print:rounded-none">
            <header className="bg-[#0b192c] text-white px-7 py-7 border-b-4 border-[#dfc18b] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <p className="text-[32px] font-extrabold tracking-tight leading-none text-[#dfc18b]">
                  Rent
                </p>
                <p className="text-[13px] text-white/75 mt-1.5">{loaded.data.company.tagline}</p>
              </div>
              <div className="sm:text-right space-y-1.5">
                <p className="text-[16px] font-bold tracking-wide text-[#dfc18b]">
                  {loaded.data.isOfficial ? "OFFICIAL QUOTATION" : "QUOTATION PREVIEW"}
                </p>
                <p className="font-mono text-[12.5px] text-white/90">
                  Ref: {loaded.data.referenceCode}
                </p>
                <span className="inline-block px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded bg-[#dfc18b] text-[#0b192c]">
                  Admin Preview
                </span>
              </div>
            </header>

            <div className="p-7 space-y-7">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-[13px]">
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#8a6526]">
                    From
                  </p>
                  <p className="font-semibold text-[#0b192c] text-[15px]">
                    {loaded.data.company.brandName}
                  </p>
                  <p className="text-[#3e5268]">{loaded.data.company.address}</p>
                  <p className="text-[#3e5268]">Email: {loaded.data.company.email}</p>
                  <p className="text-[#3e5268]">Phone: {loaded.data.company.phone}</p>
                </div>
                <div className="space-y-1 sm:text-right">
                  <p className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#8a6526]">
                    Prepared For &amp; Details
                  </p>
                  <p className="font-semibold text-[#0b192c] text-[15px]">
                    {loaded.data.customer?.name || "Customer"}
                  </p>
                  {loaded.data.customer?.email && (
                    <p className="text-[#3e5268]">{loaded.data.customer.email}</p>
                  )}
                  {loaded.data.customer?.phone && (
                    <p className="text-[#3e5268]">{loaded.data.customer.phone}</p>
                  )}
                  {loaded.data.customer?.address && (
                    <p className="text-[#3e5268]">{loaded.data.customer.address}</p>
                  )}
                  <p className="text-[#1f344d] pt-1">
                    Type: <strong>{loaded.data.bookingTypeLabel}</strong> · Date:{" "}
                    <strong>{formatDate(loaded.data.issuedAt)}</strong>
                  </p>
                  {loaded.data.validUntil && (
                    <p className="text-[#516276]">
                      Valid / Deadline: <strong>{formatDate(loaded.data.validUntil)}</strong>
                    </p>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border border-black/10 rounded-md">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#f6f0e4] border-b border-black/10 text-[11px] uppercase tracking-[0.08em] text-[#516276]">
                      <th className="py-3 px-4 font-semibold">Item / SKU</th>
                      <th className="py-3 px-3 font-semibold">Mode</th>
                      <th className="py-3 px-3 font-semibold">Qty</th>
                      <th className="py-3 px-3 font-semibold">Period</th>
                      <th className="py-3 px-3 font-semibold text-right">Unit Rate</th>
                      <th className="py-3 px-4 font-semibold text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {loaded.data.lines.map((line, i) => (
                      <tr key={i}>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#0b192c]">{line.name}</p>
                          <p className="text-[11.5px] font-mono text-[#5c6e82]">{line.sku}</p>
                          {line.specificationsLabel && (
                            <p className="text-[11.5px] font-semibold text-[#8a6526] mt-1">
                              Size: {line.specificationsLabel}
                            </p>
                          )}
                          {line.deposit > 0 && (
                            <p className="text-[11.5px] text-[#516276] mt-0.5">
                              Refundable Deposit: {formatCurrency(line.deposit)}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 font-semibold text-[12px] text-[#0b192c]">
                          {line.mode}
                        </td>
                        <td className="py-3 px-3">{line.quantity}</td>
                        <td className="py-3 px-3 text-[#3e5268] text-[12px]">
                          {line.periodLabel}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {formatCurrency(line.unitPrice)}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-[#0b192c]">
                          {formatCurrency(line.lineSubtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <dl className="w-full max-w-sm space-y-2 text-[13.5px]">
                  <div className="flex justify-between">
                    <dt className="text-[#3e5268]">Subtotal</dt>
                    <dd className="font-semibold">{formatCurrency(loaded.data.subtotal)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#3e5268]">
                      Tax / GST ({loaded.data.taxRatePercent}%)
                    </dt>
                    <dd className="font-semibold">{formatCurrency(loaded.data.taxAmount)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#3e5268]">Delivery Charge</dt>
                    <dd className="font-medium text-[#3e5268]">
                      {loaded.data.isOfficial || loaded.data.deliveryCharge > 0
                        ? formatCurrency(loaded.data.deliveryCharge)
                        : "Quoted on approval"}
                    </dd>
                  </div>
                  {loaded.data.securityDeposit > 0 && (
                    <div className="flex justify-between">
                      <dt className="text-[#3e5268]">Security Deposit (Refundable)</dt>
                      <dd className="font-semibold">
                        {formatCurrency(loaded.data.securityDeposit)}
                      </dd>
                    </div>
                  )}
                  {loaded.data.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <dt>Discount</dt>
                      <dd className="font-semibold">
                        -{formatCurrency(loaded.data.discountAmount)}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between items-center bg-[#0b192c] text-white px-4 py-3 rounded-md mt-2">
                    <dt className="text-[12.5px] uppercase tracking-wider font-semibold">
                      Total Payable
                    </dt>
                    <dd className="text-[19px] font-bold text-[#dfc18b]">
                      {formatCurrency(loaded.data.totalPayable)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-md border border-[#dfc18b] bg-[#f6f0e4] px-5 py-3.5 text-[13px] text-[#0b192c]">
                <p className="font-semibold text-[#8a6526] uppercase tracking-wide text-[11.5px] mb-0.5">
                  Payment Term
                </p>
                <p>
                  <strong>Full Payment (100%)</strong> of{" "}
                  <strong>{formatCurrency(loaded.data.totalPayable)}</strong> is payable as a single
                  payment after approval. No part-payment option applies.
                </p>
              </div>

              <div className="rounded-md border border-black/10 bg-[#f8fbf9] px-5 py-4 text-[12.5px] text-[#1f344d] space-y-2">
                <p className="font-semibold uppercase tracking-wide text-[11.5px] text-[#0b192c]">
                  {TERMS_AND_CONDITIONS_TITLE}
                </p>
                <div className="space-y-1 leading-relaxed">
                  {TERMS_AND_CONDITIONS_LINES.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>
            </div>
          </article>
        )}
      </div>
    </AdminShell>
  );
}
