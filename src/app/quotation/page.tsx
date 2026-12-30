import { ArrowLeft, FileText } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { PrintButton } from "@/components/PrintButton";
import { DocumentDownloadButton } from "@/components/DocumentDownloadButton";
import { loadQuotationFromParams } from "@/lib/quotation-loader";
import { formatCurrency, formatDate } from "@/lib/format";
import { TERMS_AND_CONDITIONS_LINES, TERMS_AND_CONDITIONS_TITLE } from "@/lib/terms";

export const dynamic = "force-dynamic";

export default async function QuotationPreviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const sp: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(raw)) {
    sp[k] = typeof v === "string" ? v : Array.isArray(v) ? v[0] : undefined;
  }

  const loaded = await loadQuotationFromParams(sp);

  return (
    <div className="min-h-screen flex flex-col print:bg-white">
      <div className="print:hidden">
        <Navbar />
      </div>
      <main className="flex-1 mx-auto w-full max-w-[920px] px-4 sm:px-6 py-10 print:p-0 print:max-w-none space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
          <a
            href={loaded.backHref}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#2b4b3d] hover:text-[#0b2e22] no-underline py-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </a>
          {loaded.data && (
            <div className="flex flex-wrap items-start gap-2.5">
              <a
                href={`/api/quotation/preview?${loaded.downloadQuery}&format=html`}
                className="btn-secondary !py-2 !px-3.5 !text-[13px] no-underline"
              >
                <FileText className="w-4 h-4" />
                Printable Sheet (A4)
              </a>
              <PrintButton label="Print / Save PDF" />
              <DocumentDownloadButton
                pdfUrl={`/api/quotation/preview?${loaded.downloadQuery}&download=1`}
                fallbackHref={`/api/quotation/preview?${loaded.downloadQuery}&format=html`}
                filename={`${loaded.data.referenceCode.replace(/[^A-Za-z0-9_-]/g, "_")}.pdf`}
                label="Download Quotation (PDF)"
                showStatusHint={true}
              />
            </div>
          )}
        </div>

        {loaded.error || !loaded.data ? (
          <div className="corner-card rounded-md bg-white p-10 text-center space-y-3">
            <FileText className="w-9 h-9 text-[#6c8779] mx-auto" />
            <h1 className="text-[20px] font-semibold text-[#0b2e22]">Quotation Unavailable</h1>
            <p className="text-[14px] text-[#3d594c]">
              {loaded.error?.message ?? "Unable to load quotation."}
            </p>
            <a href={loaded.backHref} className="btn-primary no-underline mt-2 inline-flex">
              Go Back
            </a>
          </div>
        ) : (
          <article className="bg-white border border-black/15 rounded-md overflow-hidden shadow-sm print:shadow-none print:border-0 print:rounded-none">
            {/* Dark Rent Brand Header */}
            <header className="bg-[#0b2e22] text-white px-7 py-7 border-b-4 border-[#5fd194] flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <p className="text-[32px] font-extrabold tracking-tight leading-none text-white">
                  Rent
                </p>
                <p className="text-[13px] text-white/75 mt-1.5">{loaded.data.company.tagline}</p>
              </div>
              <div className="sm:text-right space-y-1.5">
                <p className="text-[16px] font-bold tracking-wide text-[#5fd194]">
                  {loaded.data.isOfficial ? "OFFICIAL QUOTATION" : "PRE-ORDER QUOTATION"}
                </p>
                <p className="font-mono text-[12.5px] text-white/90">
                  Ref: {loaded.data.referenceCode}
                </p>
                <span
                  className={`inline-block px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider rounded ${
                    loaded.data.isOfficial
                      ? "bg-emerald-600 text-white"
                      : "bg-[#5fd194] text-[#0b2e22]"
                  }`}
                >
                  {loaded.data.isOfficial
                    ? "Approved by Admin"
                    : loaded.data.lines.some((l) => l.specificationsLabel)
                    ? "Customized Quotation"
                    : "Estimate Before Order"}
                </span>
              </div>
            </header>

            <div className="p-7 space-y-7">
              {/* Seller & Customer Meta */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-[13px]">
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#136c45]">
                    From
                  </p>
                  <p className="font-semibold text-[#0b2e22] text-[15px]">
                    {loaded.data.company.brandName}
                  </p>
                  <p className="text-[#3d594c]">{loaded.data.company.address}</p>
                  <p className="text-[#3d594c]">Email: {loaded.data.company.email}</p>
                  <p className="text-[#3d594c]">Phone: {loaded.data.company.phone}</p>
                </div>
                <div className="space-y-1 sm:text-right">
                  <p className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#136c45]">
                    Prepared For &amp; Details
                  </p>
                  <p className="font-semibold text-[#0b2e22] text-[15px]">
                    {loaded.data.customer?.name || "Prospective Customer"}
                  </p>
                  {loaded.data.customer?.email && (
                    <p className="text-[#3d594c]">{loaded.data.customer.email}</p>
                  )}
                  {loaded.data.customer?.phone && (
                    <p className="text-[#3d594c]">{loaded.data.customer.phone}</p>
                  )}
                  {loaded.data.customer?.address && (
                    <p className="text-[#3d594c]">{loaded.data.customer.address}</p>
                  )}
                  <p className="text-[#1d3c30] pt-1">
                    Type: <strong>{loaded.data.bookingTypeLabel}</strong> · Date:{" "}
                    <strong>{formatDate(loaded.data.issuedAt)}</strong>
                  </p>
                  {loaded.data.validUntil && (
                    <p className="text-[#4c695b]">
                      Valid / Deadline: <strong>{formatDate(loaded.data.validUntil)}</strong>
                    </p>
                  )}
                </div>
              </div>

              {/* Line Items Table */}
              <div className="overflow-x-auto border border-black/10 rounded-md">
                <table className="w-full text-left border-collapse text-[13px]">
                  <thead>
                    <tr className="bg-[#f2f7f4] border-b border-black/10 text-[11px] uppercase tracking-[0.08em] text-[#4c695b]">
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
                          <p className="font-semibold text-[#0b2e22]">{line.name}</p>
                          <p className="text-[11.5px] font-mono text-[#5b7669]">{line.sku}</p>
                          {line.specificationsLabel && (
                            <p className="text-[11.5px] font-semibold text-[#136c45] mt-1">
                              Custom Size: {line.specificationsLabel}
                            </p>
                          )}
                          {line.deposit > 0 && (
                            <p className="text-[11.5px] text-[#136c45] mt-0.5">
                              Refundable Deposit: {formatCurrency(line.deposit)}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3 font-semibold text-[12px]">
                          <span
                            className={
                              line.mode === "RENT" ? "text-[#136c45]" : "text-[#0b2e22]"
                            }
                          >
                            {line.mode}
                          </span>
                        </td>
                        <td className="py-3 px-3">{line.quantity}</td>
                        <td className="py-3 px-3 text-[#3d594c] text-[12px]">
                          {line.periodLabel}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {formatCurrency(line.unitPrice)}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-[#0b2e22]">
                          {formatCurrency(line.lineSubtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Totals */}
              <div className="flex justify-end">
                <dl className="w-full max-w-sm space-y-2 text-[13.5px]">
                  <div className="flex justify-between">
                    <dt className="text-[#3d594c]">Subtotal</dt>
                    <dd className="font-semibold">{formatCurrency(loaded.data.subtotal)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#3d594c]">
                      Tax / GST ({loaded.data.taxRatePercent}%)
                    </dt>
                    <dd className="font-semibold">{formatCurrency(loaded.data.taxAmount)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#3d594c]">Delivery Charge</dt>
                    <dd className="font-medium text-[#3d594c]">
                      {loaded.data.isOfficial || loaded.data.deliveryCharge > 0
                        ? formatCurrency(loaded.data.deliveryCharge)
                        : "Quoted on approval"}
                    </dd>
                  </div>
                  {loaded.data.securityDeposit > 0 && (
                    <div className="flex justify-between">
                      <dt className="text-[#3d594c]">Security Deposit (Refundable)</dt>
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
                  <div className="flex justify-between items-center bg-[#0b2e22] text-white px-4 py-3 rounded-md mt-2">
                    <dt className="text-[12.5px] uppercase tracking-wider font-semibold">
                      {loaded.data.isOfficial ? "Total Payable" : "Estimated Total"}
                    </dt>
                    <dd className="text-[19px] font-bold text-[#5fd194]">
                      {formatCurrency(loaded.data.totalPayable)}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-md border border-emerald-200 bg-emerald-50 px-5 py-3.5 text-[13px] text-emerald-950">
                <p className="font-semibold text-emerald-900 uppercase tracking-wide text-[11.5px] mb-0.5">
                  Payment Term
                </p>
                <p>
                  <strong>Full Payment (100%)</strong> of{" "}
                  <strong>{formatCurrency(loaded.data.totalPayable)}</strong> is payable as a single
                  payment after approval. No part-payment option applies.
                </p>
              </div>

              {loaded.data.notes && (
                <div className="rounded-md border border-[#5fd194]/50 bg-[#5fd194]/[0.1] px-5 py-3.5 text-[12.5px] text-[#0f4d32]">
                  <p className="font-semibold uppercase tracking-wide text-[11px] text-[#136c45] mb-1">
                    Measurement &amp; Pricing Notes
                  </p>
                  <p>{loaded.data.notes}</p>
                </div>
              )}

              <div className="rounded-md border border-black/10 bg-[#f8fbf9] px-5 py-4 text-[12.5px] text-[#1d3c30] space-y-2">
                <p className="font-semibold uppercase tracking-wide text-[11.5px] text-[#0b2e22]">
                  {TERMS_AND_CONDITIONS_TITLE}
                </p>
                <div className="space-y-1 leading-relaxed">
                  {TERMS_AND_CONDITIONS_LINES.map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>

              <footer className="border-t border-black/10 pt-4 text-[12px] text-[#4c695b] space-y-1.5">
                <p>
                  {loaded.data.isOfficial && loaded.data.paymentInstructions
                    ? loaded.data.paymentInstructions
                    : "Supported online payment methods after admin approval: UPI (GPay / PhonePe / Paytm), Net Banking (NEFT / RTGS / IMPS), Debit / Credit Card, or Manual Bank Transfer."}
                </p>
                {loaded.data.hasQuoteOnlyItems && (
                  <p className="text-amber-800">
                    One or more items are marked Price on Quote and will be finalized by the
                    administrator before payment is requested.
                  </p>
                )}
                {!loaded.data.isOfficial && (
                  <p>
                    This pre-order quotation is an estimate before submitting your request. No
                    payment is charged until administrator verification is complete.
                  </p>
                )}
              </footer>
            </div>
          </article>
        )}
      </main>
      <div className="print:hidden">
        <Footer />
      </div>
    </div>
  );
}
