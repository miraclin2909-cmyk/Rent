import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { CompanySettings, PaymentSettings } from "@/lib/settings";
import { TERMS_AND_CONDITIONS_LINES, TERMS_AND_CONDITIONS_TITLE } from "@/lib/terms";

function safeText(input: unknown): string {
  const s = String(input ?? "");
  return s
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u20B9/g, "INR ")
    .replace(/\u2192/g, "->")
    .replace(/\u00B7/g, "|")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

function pdfMoney(value: number | null | undefined, currency = "INR"): string {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "On Quote";
  }
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value));
  return safeText(`${currency} ${formatted}`);
}

function pdfDate(value: string | Date | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return "-";
  return safeText(
    new Intl.DateTimeFormat("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(d)
  );
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const cleaned = safeText(text).trim();
  if (!cleaned) return [""];
  const words = cleaned.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

const DARK = rgb(0.043, 0.18, 0.133); // #0b2e22
const LIME = rgb(0.373, 0.82, 0.58); // #5fd194
const LIME_DEEP = rgb(0.075, 0.424, 0.271); // #136c45
const MUTED = rgb(0.24, 0.35, 0.3); // #3d594c
const LIGHT_BG = rgb(0.949, 0.969, 0.957); // #f2f7f4
const BORDER = rgb(0.812, 0.878, 0.839); // #cfe0d6
const WHITE = rgb(1, 1, 1);
const EMERALD = rgb(0.024, 0.471, 0.341);
const EMERALD_BG = rgb(0.925, 0.992, 0.961);
const AMBER = rgb(0.573, 0.251, 0.055);
const AMBER_BG = rgb(1, 0.984, 0.922);

function drawHeader(
  page: PDFPage,
  fontBold: PDFFont,
  fontReg: PDFFont,
  opts: {
    brandName: string;
    tagline: string;
    docType: string;
    docRef: string;
    badgeText: string;
    badgeTone?: "dark" | "lime" | "green" | "amber";
  }
) {
  const { width, height } = page.getSize();
  const barH = 92;
  page.drawRectangle({ x: 0, y: height - barH, width, height: barH, color: DARK });
  page.drawRectangle({ x: 0, y: height - barH - 4, width, height: 4, color: LIME });

  page.drawText("Rent", {
    x: 40,
    y: height - 46,
    size: 28,
    font: fontBold,
    color: WHITE,
  });
  page.drawText(safeText(opts.tagline), {
    x: 40,
    y: height - 66,
    size: 9.5,
    font: fontReg,
    color: rgb(0.8, 0.8, 0.8),
  });

  const rightTitle = safeText(opts.docType);
  const titleW = fontBold.widthOfTextAtSize(rightTitle, 14);
  page.drawText(rightTitle, {
    x: width - 40 - titleW,
    y: height - 38,
    size: 14,
    font: fontBold,
    color: LIME,
  });

  const refLine = safeText(opts.docRef);
  const refW = fontReg.widthOfTextAtSize(refLine, 9.5);
  page.drawText(refLine, {
    x: width - 40 - refW,
    y: height - 54,
    size: 9.5,
    font: fontReg,
    color: rgb(0.9, 0.9, 0.9),
  });

  const badge = safeText(opts.badgeText);
  const badgeW = fontBold.widthOfTextAtSize(badge, 8) + 16;
  const badgeColor =
    opts.badgeTone === "green"
      ? EMERALD
      : opts.badgeTone === "amber"
      ? AMBER
      : LIME;
  const badgeTextColor =
    opts.badgeTone === "green" || opts.badgeTone === "amber" ? WHITE : DARK;

  page.drawRectangle({
    x: width - 40 - badgeW,
    y: height - 78,
    width: badgeW,
    height: 17,
    color: badgeColor,
  });
  page.drawText(badge, {
    x: width - 40 - badgeW + 8,
    y: height - 72.5,
    size: 8,
    font: fontBold,
    color: badgeTextColor,
  });

  return height - barH - 28;
}

export interface PdfQuotationData {
  referenceCode: string;
  isOfficial: boolean;
  bookingTypeLabel: string;
  issuedAt: string | Date;
  validUntil?: string | Date | null;
  company: CompanySettings;
  paymentSettings: PaymentSettings;
  customer?: {
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
  };
  lines: Array<{
    sku: string;
    name: string;
    mode: "BUY" | "RENT";
    quantity: number;
    periodLabel: string;
    unitPrice: number | null;
    deposit: number;
    lineSubtotal: number | null;
    specificationsLabel?: string | null;
  }>;
  subtotal: number;
  taxRatePercent: number;
  taxAmount: number;
  deliveryCharge: number;
  securityDeposit: number;
  discountAmount: number;
  totalPayable: number;
  hasQuoteOnlyItems?: boolean;
  rentalAdvanceAmount?: number;
  rentalBalanceAmount?: number;
  notes?: string | null;
  paymentInstructions?: string | null;
}

export async function generateQuotationPdf(data: PdfQuotationData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fontReg = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const currency = data.company.currency || "INR";

  let page = pdf.addPage([595.28, 841.89]); // A4
  const { width } = page.getSize();
  const marginX = 40;
  const contentW = width - marginX * 2;

  let y = drawHeader(page, fontBold, fontReg, {
    brandName: "Rent",
    tagline: data.company.tagline,
    docType: data.isOfficial ? "OFFICIAL QUOTATION" : "PRE-ORDER QUOTATION",
    docRef: `Ref: ${data.referenceCode}`,
    badgeText: data.isOfficial ? "APPROVED BY ADMIN" : "ESTIMATE BEFORE ORDER",
    badgeTone: data.isOfficial ? "green" : "lime",
  });

  // Two-column From / To metadata
  const colW = (contentW - 20) / 2;
  const metaTop = y;

  page.drawText("FROM", { x: marginX, y, size: 7.5, font: fontBold, color: LIME_DEEP });
  y -= 13;
  page.drawText(safeText(data.company.brandName), {
    x: marginX,
    y,
    size: 10.5,
    font: fontBold,
    color: DARK,
  });
  y -= 13;
  for (const line of [
    data.company.address,
    `Email: ${data.company.email}`,
    `Phone: ${data.company.phone}`,
  ]) {
    for (const wLine of wrapText(line, fontReg, 8.5, colW)) {
      page.drawText(wLine, { x: marginX, y, size: 8.5, font: fontReg, color: MUTED });
      y -= 11;
    }
  }

  let ry = metaTop;
  const rx = marginX + colW + 20;
  page.drawText("PREPARED FOR & DETAILS", { x: rx, y: ry, size: 7.5, font: fontBold, color: LIME_DEEP });
  ry -= 13;
  page.drawText(safeText(data.customer?.name || "Prospective Customer"), {
    x: rx,
    y: ry,
    size: 10.5,
    font: fontBold,
    color: DARK,
  });
  ry -= 13;
  const rightMeta = [
    data.customer?.email ? `Email: ${data.customer.email}` : null,
    data.customer?.phone ? `Phone: ${data.customer.phone}` : null,
    data.customer?.address ? data.customer.address : null,
    `Order Type: ${data.bookingTypeLabel}`,
    `Date: ${pdfDate(data.issuedAt)}`,
    data.validUntil ? `Valid / Deadline: ${pdfDate(data.validUntil)}` : null,
  ].filter(Boolean) as string[];
  for (const line of rightMeta) {
    for (const wLine of wrapText(line, fontReg, 8.5, colW)) {
      page.drawText(wLine, { x: rx, y: ry, size: 8.5, font: fontReg, color: MUTED });
      ry -= 11;
    }
  }

  y = Math.min(y, ry) - 16;

  // Table header
  const colX = {
    item: marginX + 6,
    type: marginX + 185,
    qty: marginX + 230,
    period: marginX + 265,
    rate: marginX + 352,
    total: marginX + contentW - 6,
  };

  page.drawRectangle({ x: marginX, y: y - 22, width: contentW, height: 22, color: LIGHT_BG, borderColor: BORDER, borderWidth: 0.75 });
  page.drawText("ITEM / SKU", { x: colX.item, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  page.drawText("MODE", { x: colX.type, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  page.drawText("QTY", { x: colX.qty, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  page.drawText("PERIOD", { x: colX.period, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  page.drawText("RATE", { x: colX.rate, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  const thTotW = fontBold.widthOfTextAtSize("AMOUNT", 7.5);
  page.drawText("AMOUNT", { x: colX.total - thTotW, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  y -= 22;

  for (const line of data.lines) {
    if (y < 180) {
      page = pdf.addPage([595.28, 841.89]);
      y = page.getSize().height - 50;
    }
    const specLines = line.specificationsLabel
      ? wrapText(`Size: ${line.specificationsLabel}`, fontBold, 6.8, 172).slice(0, 2)
      : [];
    const hasDeposit = line.deposit > 0;
    const rowH = 30 + specLines.length * 9 + (hasDeposit ? 10 : 0);
    page.drawRectangle({ x: marginX, y: y - rowH, width: contentW, height: rowH, borderColor: BORDER, borderWidth: 0.5 });

    page.drawText(safeText(line.name).slice(0, 28), { x: colX.item, y: y - 13, size: 8.8, font: fontBold, color: DARK });
    page.drawText(safeText(line.sku), { x: colX.item, y: y - 24, size: 7.5, font: fontReg, color: MUTED });
    let subY = y - 34;
    for (const sLine of specLines) {
      page.drawText(sLine, {
        x: colX.item,
        y: subY,
        size: 6.8,
        font: fontBold,
        color: LIME_DEEP,
      });
      subY -= 9;
    }
    if (hasDeposit) {
      page.drawText(safeText(`Refundable deposit: ${pdfMoney(line.deposit, currency)}`), {
        x: colX.item,
        y: subY,
        size: 7.2,
        font: fontReg,
        color: LIME_DEEP,
      });
    }

    page.drawText(line.mode, { x: colX.type, y: y - 15, size: 8.2, font: fontBold, color: line.mode === "RENT" ? LIME_DEEP : DARK });
    page.drawText(String(line.quantity), { x: colX.qty + 2, y: y - 15, size: 8.5, font: fontReg, color: DARK });
    page.drawText(safeText(line.periodLabel).slice(0, 18), { x: colX.period, y: y - 15, size: 7.8, font: fontReg, color: MUTED });
    page.drawText(pdfMoney(line.unitPrice, currency), { x: colX.rate, y: y - 15, size: 8.2, font: fontReg, color: DARK });

    const amtStr = pdfMoney(line.lineSubtotal, currency);
    const amtW = fontBold.widthOfTextAtSize(amtStr, 8.6);
    page.drawText(amtStr, { x: colX.total - amtW, y: y - 15, size: 8.6, font: fontBold, color: DARK });
    y -= rowH;
  }

  y -= 20;

  // Totals box on right
  const boxW = 245;
  const boxX = marginX + contentW - boxW;
  const rows: Array<{ label: string; value: string; bold?: boolean; color?: ReturnType<typeof rgb> }> = [
    { label: "Subtotal", value: pdfMoney(data.subtotal, currency) },
    {
      label: `Tax / GST (${data.taxRatePercent}%)`,
      value: pdfMoney(data.taxAmount, currency),
    },
    {
      label: "Delivery Charge",
      value:
        data.isOfficial || data.deliveryCharge > 0
          ? pdfMoney(data.deliveryCharge, currency)
          : "Quoted on approval",
    },
  ];
  if (data.securityDeposit > 0) {
    rows.push({
      label: "Security Deposit (Refundable)",
      value: pdfMoney(data.securityDeposit, currency),
    });
  }
  if (data.discountAmount > 0) {
    rows.push({
      label: "Discount",
      value: `- ${pdfMoney(data.discountAmount, currency)}`,
      color: EMERALD,
    });
  }

  for (const r of rows) {
    page.drawText(safeText(r.label), { x: boxX, y, size: 8.8, font: fontReg, color: MUTED });
    const vw = fontBold.widthOfTextAtSize(r.value, 8.8);
    page.drawText(r.value, { x: boxX + boxW - vw, y, size: 8.8, font: fontBold, color: r.color || DARK });
    y -= 16;
  }

  // Grand total bar
  y -= 4;
  page.drawRectangle({ x: boxX - 8, y: y - 22, width: boxW + 8, height: 28, color: DARK });
  page.drawText(data.isOfficial ? "TOTAL PAYABLE" : "ESTIMATED TOTAL", {
    x: boxX,
    y: y - 12,
    size: 9,
    font: fontBold,
    color: WHITE,
  });
  const totStr = pdfMoney(data.totalPayable, currency);
  const totW = fontBold.widthOfTextAtSize(totStr, 11.5);
  page.drawText(totStr, { x: boxX + boxW - totW - 2, y: y - 13, size: 11.5, font: fontBold, color: LIME });
  y -= 36;

  // Full payment term box
  page.drawRectangle({ x: marginX, y: y - 38, width: contentW, height: 38, color: EMERALD_BG, borderColor: EMERALD, borderWidth: 0.75 });
  page.drawText("PAYMENT TERM", {
    x: marginX + 10,
    y: y - 14,
    size: 8.2,
    font: fontBold,
    color: EMERALD,
  });
  page.drawText(
    safeText(
      `Full Payment (100%): ${pdfMoney(data.totalPayable, currency)} payable as a single payment upon approval. No part-payment applies.`
    ),
    { x: marginX + 10, y: y - 28, size: 8.2, font: fontReg, color: DARK }
  );
  y -= 52;

  // Design Notes & Terms and Conditions
  page.drawLine({ start: { x: marginX, y }, end: { x: marginX + contentW, y }, thickness: 0.5, color: BORDER });
  y -= 16;
  if (y < 140) {
    page = pdf.addPage([595.28, 841.89]);
    y = page.getSize().height - 50;
  }
  page.drawText(safeText(TERMS_AND_CONDITIONS_TITLE.toUpperCase()), {
    x: marginX,
    y,
    size: 8.2,
    font: fontBold,
    color: DARK,
  });
  y -= 13;
  for (const term of TERMS_AND_CONDITIONS_LINES) {
    for (const wLine of wrapText(term, fontReg, 7.6, contentW)) {
      if (y < 42) {
        page = pdf.addPage([595.28, 841.89]);
        y = page.getSize().height - 50;
      }
      page.drawText(wLine, { x: marginX, y, size: 7.6, font: fontReg, color: MUTED });
      y -= 10.5;
    }
    y -= 2;
  }
  y -= 6;

  // Notes & Payment Instructions
  const noteBlock = [
    data.isOfficial && data.paymentInstructions
      ? `Payment Instructions: ${data.paymentInstructions}`
      : "Supported Online Payment Methods after Approval: UPI (GPay / PhonePe / Paytm), Net Banking (NEFT / RTGS / IMPS), Debit / Credit Card, or Manual Bank Transfer.",
    data.hasQuoteOnlyItems
      ? "One or more items are marked Price on Quote and will be finalized by an administrator before payment."
      : null,
    data.notes ? `Notes: ${data.notes}` : null,
    data.isOfficial
      ? "This quotation is valid until the deadline listed above. Booking confirmation occurs only after payment verification."
      : "This is a pre-order estimate before submission. No payment is collected until the administrator reviews availability and issues final approval.",
  ].filter(Boolean) as string[];

  page.drawLine({ start: { x: marginX, y }, end: { x: marginX + contentW, y }, thickness: 0.5, color: BORDER });
  y -= 14;
  for (const note of noteBlock) {
    for (const wLine of wrapText(note, fontReg, 8, contentW)) {
      if (y < 42) {
        page = pdf.addPage([595.28, 841.89]);
        y = page.getSize().height - 50;
      }
      page.drawText(wLine, { x: marginX, y, size: 8, font: fontReg, color: MUTED });
      y -= 11;
    }
    y -= 3;
  }

  // Footer
  page.drawText(
    safeText("Rent - System-generated quotation document."),
    { x: marginX, y: 24, size: 7.5, font: fontReg, color: MUTED }
  );

  return pdf.save();
}

export interface PdfBillData {
  invoiceNumber: string;
  requestCode: string;
  bookingType: "BUY" | "RENT";
  isFullyPaid: boolean;
  isSinglePaymentReceipt: boolean;
  issuedAt: string | Date;
  company: CompanySettings;
  customer: {
    name: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    state: string;
    postalCode: string;
  };
  rentalPeriod?: {
    startDate: string;
    endDate: string;
    durationDays: number;
  } | null;
  items: Array<{
    sku: string;
    name: string;
    quantity: number;
    unitPrice: number | null;
    deposit: number;
    lineTotal: number | null;
  }>;
  quotation: {
    subtotal: number;
    taxAmount: number;
    deliveryCharge: number;
    securityDeposit: number;
    discountAmount: number;
    totalPayable: number;
  };
  verifiedPayments: Array<{
    date: string;
    method: string;
    reference: string;
    amount: number;
    remarks: string | null;
  }>;
  totalVerifiedPaid: number;
  remainingBalance: number;
}

export async function generateBillPdf(data: PdfBillData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const fontReg = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const currency = data.company.currency || "INR";

  let page = pdf.addPage([595.28, 841.89]); // A4
  const { width } = page.getSize();
  const marginX = 40;
  const contentW = width - marginX * 2;

  const docType = data.isSinglePaymentReceipt
    ? "PAYMENT RECEIPT"
    : data.isFullyPaid
    ? "TAX INVOICE / BILL"
    : "ADVANCE PAYMENT BILL";

  const badgeText = data.isFullyPaid ? "PAID IN FULL" : "PARTIALLY PAID";

  let y = drawHeader(page, fontBold, fontReg, {
    brandName: "Rent",
    tagline: data.company.tagline,
    docType,
    docRef: `Invoice: ${data.invoiceNumber}`,
    badgeText,
    badgeTone: data.isFullyPaid ? "green" : "amber",
  });

  // Seller / Bill To
  const colW = (contentW - 20) / 2;
  const topY = y;

  page.drawText("SOLD / SUPPLIED BY", { x: marginX, y, size: 7.5, font: fontBold, color: LIME_DEEP });
  y -= 13;
  page.drawText(safeText(data.company.brandName), { x: marginX, y, size: 10.5, font: fontBold, color: DARK });
  y -= 13;
  for (const line of [
    data.company.address,
    `Email: ${data.company.email}`,
    `Phone: ${data.company.phone}`,
  ]) {
    for (const wLine of wrapText(line, fontReg, 8.5, colW)) {
      page.drawText(wLine, { x: marginX, y, size: 8.5, font: fontReg, color: MUTED });
      y -= 11;
    }
  }

  let ry = topY;
  const rx = marginX + colW + 20;
  page.drawText("BILL TO", { x: rx, y: ry, size: 7.5, font: fontBold, color: LIME_DEEP });
  ry -= 13;
  page.drawText(safeText(data.customer.name), { x: rx, y: ry, size: 10.5, font: fontBold, color: DARK });
  ry -= 13;
  for (const line of [
    `${data.customer.address}, ${data.customer.city}, ${data.customer.state} ${data.customer.postalCode}`,
    `Email: ${data.customer.email}`,
    `Phone: ${data.customer.phone}`,
  ]) {
    for (const wLine of wrapText(line, fontReg, 8.5, colW)) {
      page.drawText(wLine, { x: rx, y: ry, size: 8.5, font: fontReg, color: MUTED });
      ry -= 11;
    }
  }

  y = Math.min(y, ry) - 14;

  // Meta strip
  page.drawRectangle({ x: marginX, y: y - 34, width: contentW, height: 34, color: LIGHT_BG, borderColor: BORDER, borderWidth: 0.75 });
  const cells = [
    { label: "REQUEST ID", val: data.requestCode },
    { label: "ORDER TYPE", val: data.bookingType === "RENT" ? "RENTAL" : "PURCHASE" },
    { label: "ISSUE DATE", val: pdfDate(data.issuedAt) },
    {
      label: data.rentalPeriod ? "RENTAL PERIOD" : "PAYMENT STATUS",
      val: data.rentalPeriod
        ? `${pdfDate(data.rentalPeriod.startDate)} - ${pdfDate(data.rentalPeriod.endDate)}`
        : data.isFullyPaid
        ? "Verified (Full)"
        : "Advance Verified",
    },
  ];
  const cellW = contentW / cells.length;
  cells.forEach((c, idx) => {
    const cx = marginX + idx * cellW + 10;
    page.drawText(c.label, { x: cx, y: y - 12, size: 6.8, font: fontBold, color: MUTED });
    page.drawText(safeText(c.val), { x: cx, y: y - 25, size: 8.4, font: fontBold, color: DARK });
  });
  y -= 50;

  // Items table
  const colX = {
    item: marginX + 6,
    qty: marginX + 260,
    rate: marginX + 310,
    deposit: marginX + 390,
    total: marginX + contentW - 6,
  };
  page.drawRectangle({ x: marginX, y: y - 22, width: contentW, height: 22, color: LIGHT_BG, borderColor: BORDER, borderWidth: 0.75 });
  page.drawText("DESCRIPTION / SKU", { x: colX.item, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  page.drawText("QTY", { x: colX.qty, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  page.drawText("UNIT RATE", { x: colX.rate, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  page.drawText("DEPOSIT", { x: colX.deposit, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  const totHdrW = fontBold.widthOfTextAtSize("AMOUNT", 7.5);
  page.drawText("AMOUNT", { x: colX.total - totHdrW, y: y - 14.5, size: 7.5, font: fontBold, color: MUTED });
  y -= 22;

  for (const item of data.items) {
    if (y < 220) {
      page = pdf.addPage([595.28, 841.89]);
      y = page.getSize().height - 50;
    }
    const rowH = 30;
    page.drawRectangle({ x: marginX, y: y - rowH, width: contentW, height: rowH, borderColor: BORDER, borderWidth: 0.5 });
    page.drawText(safeText(item.name).slice(0, 38), { x: colX.item, y: y - 13, size: 8.8, font: fontBold, color: DARK });
    page.drawText(safeText(item.sku), { x: colX.item, y: y - 24, size: 7.5, font: fontReg, color: MUTED });
    page.drawText(String(item.quantity), { x: colX.qty + 4, y: y - 16, size: 8.5, font: fontReg, color: DARK });
    page.drawText(pdfMoney(item.unitPrice, currency), { x: colX.rate, y: y - 16, size: 8.2, font: fontReg, color: DARK });
    page.drawText(item.deposit > 0 ? pdfMoney(item.deposit, currency) : "-", {
      x: colX.deposit,
      y: y - 16,
      size: 8.2,
      font: fontReg,
      color: MUTED,
    });
    const amtStr = pdfMoney(item.lineTotal, currency);
    const amtW = fontBold.widthOfTextAtSize(amtStr, 8.6);
    page.drawText(amtStr, { x: colX.total - amtW, y: y - 16, size: 8.6, font: fontBold, color: DARK });
    y -= rowH;
  }

  y -= 18;

  // Totals breakdown
  const boxW = 245;
  const boxX = marginX + contentW - boxW;
  const breakdown: Array<{ label: string; value: string; color?: ReturnType<typeof rgb> }> = [
    { label: "Subtotal", value: pdfMoney(data.quotation.subtotal, currency) },
    { label: "Tax / GST", value: pdfMoney(data.quotation.taxAmount, currency) },
    { label: "Delivery Charge", value: pdfMoney(data.quotation.deliveryCharge, currency) },
  ];
  if (data.quotation.securityDeposit > 0) {
    breakdown.push({
      label: "Security Deposit (Refundable)",
      value: pdfMoney(data.quotation.securityDeposit, currency),
    });
  }
  if (data.quotation.discountAmount > 0) {
    breakdown.push({
      label: "Discount",
      value: `- ${pdfMoney(data.quotation.discountAmount, currency)}`,
      color: EMERALD,
    });
  }
  for (const r of breakdown) {
    page.drawText(safeText(r.label), { x: boxX, y, size: 8.8, font: fontReg, color: MUTED });
    const vw = fontBold.widthOfTextAtSize(r.value, 8.8);
    page.drawText(r.value, { x: boxX + boxW - vw, y, size: 8.8, font: fontBold, color: r.color || DARK });
    y -= 15;
  }

  y -= 4;
  page.drawRectangle({ x: boxX - 8, y: y - 22, width: boxW + 8, height: 26, color: LIGHT_BG, borderColor: DARK, borderWidth: 1 });
  page.drawText("TOTAL INVOICE AMOUNT", { x: boxX, y: y - 12.5, size: 8.5, font: fontBold, color: DARK });
  const invStr = pdfMoney(data.quotation.totalPayable, currency);
  const invW = fontBold.widthOfTextAtSize(invStr, 10);
  page.drawText(invStr, { x: boxX + boxW - invW - 2, y: y - 12.5, size: 10, font: fontBold, color: DARK });
  y -= 34;

  // Paid & balance highlight
  page.drawRectangle({
    x: boxX - 8,
    y: y - 40,
    width: boxW + 8,
    height: 40,
    color: data.isFullyPaid ? EMERALD_BG : AMBER_BG,
    borderColor: data.isFullyPaid ? EMERALD : AMBER,
    borderWidth: 0.9,
  });
  page.drawText("VERIFIED AMOUNT PAID", { x: boxX, y: y - 14, size: 8.2, font: fontBold, color: EMERALD });
  const paidStr = pdfMoney(data.totalVerifiedPaid, currency);
  const paidW = fontBold.widthOfTextAtSize(paidStr, 9.2);
  page.drawText(paidStr, { x: boxX + boxW - paidW - 2, y: y - 14, size: 9.2, font: fontBold, color: EMERALD });

  page.drawText(data.remainingBalance > 0 ? "REMAINING BALANCE DUE" : "BALANCE DUE", {
    x: boxX,
    y: y - 30,
    size: 8.2,
    font: fontBold,
    color: data.remainingBalance > 0 ? AMBER : EMERALD,
  });
  const balStr = data.remainingBalance > 0 ? pdfMoney(data.remainingBalance, currency) : pdfMoney(0, currency);
  const balW = fontBold.widthOfTextAtSize(balStr, 9.2);
  page.drawText(balStr, {
    x: boxX + boxW - balW - 2,
    y: y - 30,
    size: 9.2,
    font: fontBold,
    color: data.remainingBalance > 0 ? AMBER : EMERALD,
  });
  y -= 56;

  // Verified Payments Ledger
  page.drawText("VERIFIED PAYMENT RECORDS", { x: marginX, y, size: 8.2, font: fontBold, color: DARK });
  y -= 10;
  page.drawRectangle({ x: marginX, y: y - 20, width: contentW, height: 20, color: LIGHT_BG, borderColor: BORDER, borderWidth: 0.75 });
  page.drawText("DATE", { x: marginX + 6, y: y - 13, size: 7.2, font: fontBold, color: MUTED });
  page.drawText("METHOD", { x: marginX + 100, y: y - 13, size: 7.2, font: fontBold, color: MUTED });
  page.drawText("TRANSACTION REF", { x: marginX + 225, y: y - 13, size: 7.2, font: fontBold, color: MUTED });
  const pAmtHdrW = fontBold.widthOfTextAtSize("AMOUNT PAID", 7.2);
  page.drawText("AMOUNT PAID", { x: marginX + contentW - 6 - pAmtHdrW, y: y - 13, size: 7.2, font: fontBold, color: MUTED });
  y -= 20;

  for (const pay of data.verifiedPayments) {
    if (y < 70) {
      page = pdf.addPage([595.28, 841.89]);
      y = page.getSize().height - 50;
    }
    page.drawRectangle({ x: marginX, y: y - 24, width: contentW, height: 24, borderColor: BORDER, borderWidth: 0.5 });
    page.drawText(pdfDate(pay.date), { x: marginX + 6, y: y - 15, size: 8.2, font: fontReg, color: DARK });
    page.drawText(safeText(pay.method.replace(/_/g, " ")), { x: marginX + 100, y: y - 15, size: 8.2, font: fontReg, color: DARK });
    page.drawText(safeText(pay.reference || "-").slice(0, 32), { x: marginX + 225, y: y - 15, size: 8.2, font: fontReg, color: DARK });
    const paStr = pdfMoney(pay.amount, currency);
    const paW = fontBold.widthOfTextAtSize(paStr, 8.4);
    page.drawText(paStr, { x: marginX + contentW - 6 - paW, y: y - 15, size: 8.4, font: fontBold, color: EMERALD });
    y -= 24;
  }

  y -= 22;
  page.drawLine({ start: { x: marginX, y }, end: { x: marginX + contentW, y }, thickness: 0.5, color: BORDER });
  y -= 14;
  page.drawText(
    safeText(
      "This is a computer-generated invoice/receipt verified by the administrator. No physical signature is required."
    ),
    { x: marginX, y, size: 8, font: fontReg, color: MUTED }
  );
  if (!data.isFullyPaid) {
    y -= 12;
    page.drawText(
      safeText(
        "Please settle the remaining balance through your customer portal to receive the Final Paid-in-Full Tax Invoice."
      ),
      { x: marginX, y, size: 8, font: fontReg, color: AMBER }
    );
  }

  page.drawText(safeText(`${data.company.brandName} | ${data.company.email} | ${data.company.phone}`), {
    x: marginX,
    y: 24,
    size: 7.5,
    font: fontReg,
    color: MUTED,
  });

  return pdf.save();
}
