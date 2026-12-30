import type { PdfBillData, PdfQuotationData } from "@/lib/pdf-documents";
import { TERMS_AND_CONDITIONS_LINES, TERMS_AND_CONDITIONS_TITLE } from "@/lib/terms";

function renderBrandMark(_brandName: string): string {
  return `<p class="brand">Rent</p>`;
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function money(value: number | null | undefined, currency = "INR"): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "Price on Quote";
  }
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

function fmtDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

const SHARED_CSS = `
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: #e7f0ea;
    color: #0b2e22;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
    padding: 24px 16px 40px;
  }
  .toolbar {
    max-width: 820px;
    margin: 0 auto 14px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    justify-content: space-between;
  }
  .toolbar-actions { display: flex; flex-wrap: wrap; gap: 8px; }
  .btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 8px 14px;
    border-radius: 9999px;
    font-size: 12.5px;
    font-weight: 600;
    text-decoration: none;
    cursor: pointer;
    border: 1px solid rgba(17,17,17,0.18);
    background: #ffffff;
    color: #0b2e22;
  }
  .btn:hover { background: #e7f0ea; }
  .btn-dark { background: #0b2e22; border-color: #0b2e22; color: #ffffff; }
  .btn-dark:hover { background: #5fd194; border-color: #5fd194; color: #0b2e22; }
  .hint {
    max-width: 820px;
    margin: 0 auto 14px;
    background: #fffbeb;
    border: 1px solid #fde68a;
    color: #78350f;
    padding: 9px 14px;
    border-radius: 6px;
    font-size: 12px;
  }
  .sheet {
    max-width: 820px;
    margin: 0 auto;
    background: #ffffff;
    border: 1px solid rgba(17,17,17,0.14);
    border-radius: 6px;
    overflow: hidden;
  }
  .header {
    background: #0b2e22;
    color: #ffffff;
    padding: 26px 32px;
    border-bottom: 4px solid #5fd194;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 16px;
    align-items: flex-start;
  }
  .brand-logo { height: 44px; width: auto; max-width: 190px; object-fit: contain; display: block; margin-bottom: 6px; }
  .brand { font-size: 24px; font-weight: 800; letter-spacing: 0.02em; margin: 0; }
  .tagline { font-size: 12.5px; color: #b5cfc0; margin: 4px 0 0; }
  .doc-right { text-align: right; }
  .doc-type { font-size: 15px; font-weight: 800; color: #5fd194; letter-spacing: 0.05em; margin: 0; }
  .doc-ref { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #dce9e1; margin: 4px 0 8px; }
  .badge {
    display: inline-block;
    padding: 3px 10px;
    border-radius: 4px;
    font-size: 10.5px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }
  .badge-green { background: #059669; color: #ffffff; }
  .badge-amber { background: #b45309; color: #ffffff; }
  .badge-lime { background: #5fd194; color: #0b2e22; }
  .body { padding: 28px 32px; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 22px; font-size: 13px; }
  .label { font-size: 10.5px; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: #136c45; margin: 0 0 6px; }
  .strong { font-weight: 700; color: #0b2e22; font-size: 14.5px; margin: 0 0 4px; }
  .muted { color: #3d594c; margin: 2px 0; line-height: 1.45; }
  .meta-strip {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 12px;
    background: #f2f7f4;
    border: 1px solid rgba(17,17,17,0.1);
    border-radius: 6px;
    padding: 12px 16px;
    margin-bottom: 22px;
    font-size: 12.5px;
  }
  .meta-strip .k { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #5b7669; font-weight: 700; }
  .meta-strip .v { font-weight: 700; color: #0b2e22; margin-top: 3px; }
  table { width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12.8px; border: 1px solid rgba(17,17,17,0.12); }
  th {
    background: #f2f7f4;
    text-align: left;
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.08em;
    color: #3d594c;
    padding: 10px 12px;
    border-bottom: 1px solid rgba(17,17,17,0.12);
  }
  td { padding: 10px 12px; border-bottom: 1px solid rgba(17,17,17,0.07); vertical-align: top; }
  .right { text-align: right; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11.5px; color: #4c695b; }
  .totals-wrap { display: flex; justify-content: flex-end; margin-bottom: 22px; }
  .totals { width: 100%; max-width: 340px; font-size: 13px; }
  .t-row { display: flex; justify-content: space-between; padding: 5px 0; }
  .t-grand {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: #0b2e22;
    color: #ffffff;
    padding: 11px 14px;
    border-radius: 5px;
    margin-top: 8px;
    font-weight: 700;
  }
  .t-grand .val { color: #5fd194; font-size: 17px; }
  .t-inv {
    display: flex;
    justify-content: space-between;
    border-top: 1.5px solid #0b2e22;
    padding: 9px 0 6px;
    margin-top: 6px;
    font-weight: 800;
    font-size: 14.5px;
  }
  .status-box {
    border-radius: 6px;
    padding: 10px 14px;
    margin-top: 8px;
    font-size: 13px;
    border: 1px solid #a7f3d0;
    background: #ecfdf5;
  }
  .status-box.partial { border-color: #fde68a; background: #fffbeb; }
  .note-box {
    border: 1px solid #a7f3d0;
    background: #ecfdf5;
    color: #064e3b;
    border-radius: 6px;
    padding: 12px 16px;
    font-size: 12.5px;
    margin-bottom: 18px;
  }
  .footer {
    border-top: 1px solid rgba(17,17,17,0.1);
    padding-top: 14px;
    font-size: 11.5px;
    color: #4c695b;
    line-height: 1.5;
  }
  @media (max-width: 640px) {
    .grid-2 { grid-template-columns: 1fr; }
    .meta-strip { grid-template-columns: 1fr 1fr; }
    .doc-right { text-align: left; }
    .body, .header { padding: 20px; }
  }
  @media print {
    @page { size: A4; margin: 8mm; }
    body { background: #ffffff; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .toolbar, .hint { display: none !important; }
    .sheet { border: none; border-radius: 0; max-width: none; }
  }
`;

export function renderBillHtml(
  data: PdfBillData,
  opts: { backHref?: string; pdfUrl?: string } = {}
): string {
  const currency = data.company.currency || "INR";
  const docType = data.isSinglePaymentReceipt
    ? "PAYMENT RECEIPT"
    : data.isFullyPaid
    ? "TAX INVOICE / BILL"
    : "ADVANCE PAYMENT BILL";
  const badgeClass = data.isFullyPaid ? "badge-green" : "badge-amber";
  const badgeLabel = data.isFullyPaid ? "Paid in Full" : "Partially Paid";

  const itemRows = data.items
    .map(
      (i) => `
      <tr>
        <td><strong>${esc(i.name)}</strong><div class="mono">${esc(i.sku)}</div></td>
        <td>${esc(i.quantity)}</td>
        <td class="right">${esc(money(i.unitPrice, currency))}</td>
        <td class="right" style="color:#666;">${i.deposit > 0 ? esc(money(i.deposit, currency)) : "—"}</td>
        <td class="right"><strong>${esc(money(i.lineTotal, currency))}</strong></td>
      </tr>`
    )
    .join("");

  const paymentRows = data.verifiedPayments
    .map(
      (p) => `
      <tr>
        <td>${esc(fmtDate(p.date))}</td>
        <td><strong>${esc(p.method.replace(/_/g, " "))}</strong></td>
        <td class="mono">${esc(p.reference || "—")}</td>
        <td class="right" style="color:#065f46;"><strong>${esc(money(p.amount, currency))}</strong></td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(data.invoiceNumber)} — ${esc(docType)}</title>
  <style>${SHARED_CSS}</style>
</head>
<body>
  <div class="toolbar">
    ${opts.backHref ? `<a class="btn" href="${esc(opts.backHref)}">&larr; Back</a>` : `<span></span>`}
    <div class="toolbar-actions">
      <button class="btn" type="button" onclick="try{window.print();}catch(e){}document.getElementById('print-hint').style.display='block';">Print / Save as PDF</button>
      ${
        opts.pdfUrl
          ? `<button class="btn btn-dark" type="button" onclick="(async()=>{try{const r=await fetch('${esc(opts.pdfUrl)}',{credentials:'include'});if(!r.ok)throw new Error('HTTP '+r.status);const b=await r.blob();const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download='${esc(data.invoiceNumber)}.pdf';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);}catch(e){document.getElementById('print-hint').style.display='block';}})();">Download PDF</button>`
          : ""
      }
    </div>
  </div>
  <div id="print-hint" class="hint" style="display:none;">
    Tip: If this preview window blocks automatic downloads or print popups, press <strong>Ctrl+P</strong> (Windows) or <strong>Cmd+P</strong> (Mac) and select <strong>Save as PDF</strong> to save this invoice directly.
  </div>
  <article class="sheet">
    <header class="header">
      <div>
        ${renderBrandMark(data.company.brandName)}
        <p class="tagline">${esc(data.company.tagline)}</p>
      </div>
      <div class="doc-right">
        <p class="doc-type">${esc(docType)}</p>
        <p class="doc-ref">Invoice: ${esc(data.invoiceNumber)}</p>
        <span class="badge ${badgeClass}">${esc(badgeLabel)}</span>
      </div>
    </header>
    <div class="body">
      <div class="grid-2">
        <div>
          <p class="label">Sold / Supplied By</p>
          <p class="strong">${esc(data.company.brandName)}</p>
          <p class="muted">${esc(data.company.address)}</p>
          <p class="muted">Email: ${esc(data.company.email)}</p>
          <p class="muted">Phone: ${esc(data.company.phone)}</p>
        </div>
        <div style="text-align:right;">
          <p class="label">Bill To</p>
          <p class="strong">${esc(data.customer.name)}</p>
          <p class="muted">${esc(data.customer.address)}, ${esc(data.customer.city)}, ${esc(data.customer.state)} ${esc(data.customer.postalCode)}</p>
          <p class="muted">${esc(data.customer.email)}</p>
          <p class="muted">${esc(data.customer.phone)}</p>
        </div>
      </div>

      <div class="meta-strip">
        <div><div class="k">Request ID</div><div class="v mono" style="color:#0b2e22;">${esc(data.requestCode)}</div></div>
        <div><div class="k">Order Type</div><div class="v">${data.bookingType === "RENT" ? "Equipment Rental" : "Purchase"}</div></div>
        <div><div class="k">Issue Date</div><div class="v">${esc(fmtDate(data.issuedAt))}</div></div>
        <div><div class="k">${data.rentalPeriod ? "Rental Period" : "Payment Status"}</div><div class="v">${
          data.rentalPeriod
            ? `${esc(fmtDate(data.rentalPeriod.startDate))} – ${esc(fmtDate(data.rentalPeriod.endDate))}`
            : data.isFullyPaid
            ? "Verified (Full)"
            : "Advance Verified"
        }</div></div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Description / SKU</th>
            <th>Qty</th>
            <th class="right">Unit Rate</th>
            <th class="right">Deposit</th>
            <th class="right">Amount</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>

      <div class="totals-wrap">
        <div class="totals">
          <div class="t-row"><span style="color:#3d594c;">Subtotal</span><strong>${esc(money(data.quotation.subtotal, currency))}</strong></div>
          <div class="t-row"><span style="color:#3d594c;">Tax / GST</span><strong>${esc(money(data.quotation.taxAmount, currency))}</strong></div>
          <div class="t-row"><span style="color:#3d594c;">Delivery Charge</span><strong>${esc(money(data.quotation.deliveryCharge, currency))}</strong></div>
          ${data.quotation.securityDeposit > 0 ? `<div class="t-row"><span style="color:#3d594c;">Security Deposit (Refundable)</span><strong>${esc(money(data.quotation.securityDeposit, currency))}</strong></div>` : ""}
          ${data.quotation.discountAmount > 0 ? `<div class="t-row" style="color:#047857;"><span>Discount</span><strong>-${esc(money(data.quotation.discountAmount, currency))}</strong></div>` : ""}
          <div class="t-inv"><span>Total Invoice Amount</span><span>${esc(money(data.quotation.totalPayable, currency))}</span></div>
          <div class="status-box ${data.isFullyPaid ? "" : "partial"}">
            <div class="t-row" style="color:#065f46;font-weight:700;"><span>Verified Amount Paid</span><span>${esc(money(data.totalVerifiedPaid, currency))}</span></div>
            <div class="t-row" style="color:${data.remainingBalance > 0 ? "#92400e" : "#065f46"};font-weight:700;"><span>${data.remainingBalance > 0 ? "Remaining Balance Due" : "Balance Due"}</span><span>${esc(money(data.remainingBalance, currency))}</span></div>
          </div>
        </div>
      </div>

      <p class="label" style="color:#0b2e22;margin-bottom:8px;">Verified Payment Records</p>
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Method</th>
            <th>Transaction Ref</th>
            <th class="right">Amount Paid</th>
          </tr>
        </thead>
        <tbody>${paymentRows}</tbody>
      </table>

      <footer class="footer">
        <p style="margin:0 0 4px;">This is a computer-generated invoice/receipt verified by the administrator. No physical signature is required.</p>
        ${!data.isFullyPaid ? `<p style="margin:0 0 4px;color:#92400e;">Settle the remaining balance from your customer portal to receive your final Paid-in-Full Tax Invoice.</p>` : ""}
        <p style="margin:6px 0 0;color:#6c8779;">${esc(data.company.brandName)} &middot; ${esc(data.company.email)} &middot; ${esc(data.company.phone)}</p>
      </footer>
    </div>
  </article>
</body>
</html>`;
}

export function renderQuotationHtml(
  data: PdfQuotationData,
  opts: { backHref?: string; pdfUrl?: string } = {}
): string {
  const currency = data.company.currency || "INR";
  const docType = data.isOfficial ? "OFFICIAL QUOTATION" : "PRE-ORDER QUOTATION";
  const rows = data.lines
    .map(
      (l) => `
      <tr>
        <td>
          <strong>${esc(l.name)}</strong>
          <div class="mono">${esc(l.sku)}</div>
          ${l.specificationsLabel ? `<div style="font-size:11px;font-weight:600;color:#136c45;margin-top:3px;">Custom Size: ${esc(l.specificationsLabel)}</div>` : ""}
          ${l.deposit > 0 ? `<div style="font-size:11px;color:#136c45;margin-top:2px;">Refundable Deposit: ${esc(money(l.deposit, currency))}</div>` : ""}
        </td>
        <td><strong style="color:${l.mode === "RENT" ? "#136c45" : "#0b2e22"};">${esc(l.mode)}</strong></td>
        <td>${esc(l.quantity)}</td>
        <td style="color:#3d594c;font-size:12px;">${esc(l.periodLabel)}</td>
        <td class="right">${esc(money(l.unitPrice, currency))}</td>
        <td class="right"><strong>${esc(money(l.lineSubtotal, currency))}</strong></td>
      </tr>`
    )
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${esc(data.referenceCode)} — ${esc(docType)}</title>
  <style>${SHARED_CSS}</style>
</head>
<body>
  <div class="toolbar">
    ${opts.backHref ? `<a class="btn" href="${esc(opts.backHref)}">&larr; Back</a>` : `<span></span>`}
    <div class="toolbar-actions">
      <button class="btn" type="button" onclick="try{window.print();}catch(e){}document.getElementById('print-hint').style.display='block';">Print / Save as PDF</button>
      ${
        opts.pdfUrl
          ? `<button class="btn btn-dark" type="button" onclick="(async()=>{try{const r=await fetch('${esc(opts.pdfUrl)}',{credentials:'include'});if(!r.ok)throw new Error('HTTP '+r.status);const b=await r.blob();const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download='${esc(data.referenceCode)}.pdf';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),4000);}catch(e){document.getElementById('print-hint').style.display='block';}})();">Download PDF</button>`
          : ""
      }
    </div>
  </div>
  <div id="print-hint" class="hint" style="display:none;">
    Tip: If this preview window blocks automatic downloads or print popups, press <strong>Ctrl+P</strong> (Windows) or <strong>Cmd+P</strong> (Mac) and select <strong>Save as PDF</strong>.
  </div>
  <article class="sheet">
    <header class="header">
      <div>
        ${renderBrandMark(data.company.brandName)}
        <p class="tagline">${esc(data.company.tagline)}</p>
      </div>
      <div class="doc-right">
        <p class="doc-type">${esc(docType)}</p>
        <p class="doc-ref">Ref: ${esc(data.referenceCode)}</p>
        <span class="badge ${data.isOfficial ? "badge-green" : "badge-lime"}">${data.isOfficial ? "Approved by Admin" : "Estimate Before Order"}</span>
      </div>
    </header>
    <div class="body">
      <div class="grid-2">
        <div>
          <p class="label">From</p>
          <p class="strong">${esc(data.company.brandName)}</p>
          <p class="muted">${esc(data.company.address)}</p>
          <p class="muted">Email: ${esc(data.company.email)}</p>
          <p class="muted">Phone: ${esc(data.company.phone)}</p>
        </div>
        <div style="text-align:right;">
          <p class="label">Prepared For &amp; Details</p>
          <p class="strong">${esc(data.customer?.name || "Prospective Customer")}</p>
          ${data.customer?.email ? `<p class="muted">${esc(data.customer.email)}</p>` : ""}
          ${data.customer?.phone ? `<p class="muted">${esc(data.customer.phone)}</p>` : ""}
          ${data.customer?.address ? `<p class="muted">${esc(data.customer.address)}</p>` : ""}
          <p class="muted" style="margin-top:6px;">Type: <strong>${esc(data.bookingTypeLabel)}</strong> &middot; Date: <strong>${esc(fmtDate(data.issuedAt))}</strong></p>
          ${data.validUntil ? `<p class="muted">Valid / Deadline: <strong>${esc(fmtDate(data.validUntil))}</strong></p>` : ""}
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Item / SKU</th>
            <th>Mode</th>
            <th>Qty</th>
            <th>Period</th>
            <th class="right">Unit Rate</th>
            <th class="right">Amount</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>

      <div class="totals-wrap">
        <div class="totals">
          <div class="t-row"><span style="color:#3d594c;">Subtotal</span><strong>${esc(money(data.subtotal, currency))}</strong></div>
          <div class="t-row"><span style="color:#3d594c;">Tax / GST (${esc(data.taxRatePercent)}%)</span><strong>${esc(money(data.taxAmount, currency))}</strong></div>
          <div class="t-row"><span style="color:#3d594c;">Delivery Charge</span><strong>${data.isOfficial || data.deliveryCharge > 0 ? esc(money(data.deliveryCharge, currency)) : "Quoted on approval"}</strong></div>
          ${data.securityDeposit > 0 ? `<div class="t-row"><span style="color:#3d594c;">Security Deposit (Refundable)</span><strong>${esc(money(data.securityDeposit, currency))}</strong></div>` : ""}
          ${data.discountAmount > 0 ? `<div class="t-row" style="color:#047857;"><span>Discount</span><strong>-${esc(money(data.discountAmount, currency))}</strong></div>` : ""}
          <div class="t-grand"><span>${data.isOfficial ? "TOTAL PAYABLE" : "ESTIMATED TOTAL"}</span><span class="val">${esc(money(data.totalPayable, currency))}</span></div>
        </div>
      </div>

      <div class="note-box">
        <strong>Payment Term:</strong>
        Full Payment (100%) of <strong>${esc(money(data.totalPayable, currency))}</strong> payable as a single payment after approval. No part-payment applies.
      </div>

      ${data.notes ? `
        <div class="note-box" style="background:#e3f4eb;border-color:#5fd194;color:#0f4d32;">
          <strong>Measurement &amp; Pricing Notes:</strong> ${esc(data.notes)}
        </div>` : ""}

      <div class="note-box" style="background:#f8fbf9;border-color:#cfe0d6;color:#1d3c30;">
        <p style="margin:0 0 8px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;font-size:11.5px;color:#0b2e22;">${esc(TERMS_AND_CONDITIONS_TITLE)}</p>
        <div style="display:flex;flex-direction:column;gap:4px;font-size:12px;line-height:1.45;">
          ${TERMS_AND_CONDITIONS_LINES.map((line) => `<p style="margin:0;">${esc(line)}</p>`).join("")}
        </div>
      </div>

      <footer class="footer">
        <p style="margin:0 0 4px;">${esc(
          data.isOfficial && data.paymentInstructions
            ? data.paymentInstructions
            : "Supported online payment methods after admin approval: UPI (GPay / PhonePe / Paytm), Net Banking (NEFT / RTGS / IMPS), Debit / Credit Card, or Manual Bank Transfer."
        )}</p>
        ${data.hasQuoteOnlyItems ? `<p style="margin:0 0 4px;color:#92400e;">One or more items are marked Price on Quote and will be finalized by an administrator.</p>` : ""}
        <p style="margin:0;">${data.isOfficial ? "Booking confirmation occurs only after payment verification." : "This pre-order quotation is an estimate before submitting your request. No payment is charged until administrator approval."}</p>
      </footer>
    </div>
  </article>
</body>
</html>`;
}
