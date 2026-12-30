import { calculateRentalAdvance } from "@/lib/payment-options";

export interface QuotationLineInput {
  mode: "BUY" | "RENT";
  sku: string;
  name: string;
  quantity: number;
  unitPrice: number | null;
  rentalBasis?: "DAILY" | "WEEKLY" | "MONTHLY";
  durationDays?: number;
  startDate?: string;
  endDate?: string;
  securityDeposit?: number | null;
}

export interface ComputedQuotationLine extends QuotationLineInput {
  multiplier: number;
  lineSubtotal: number | null;
  lineDeposit: number;
}

export interface ComputedQuotationEstimate {
  lines: ComputedQuotationLine[];
  buySubtotal: number;
  rentSubtotal: number;
  subtotal: number;
  taxRatePercent: number;
  taxAmount: number;
  securityDeposit: number;
  estimatedTotal: number;
  hasQuoteOnlyItems: boolean;
  rentalPortionWithTax: number;
  rentalAdvanceAmount: number;
  rentalBalanceAmount: number;
}

export function calculateBillingMultiplier(
  rentalBasis: "DAILY" | "WEEKLY" | "MONTHLY" = "DAILY",
  durationDays = 1
): number {
  const safeDays = Math.max(1, Math.round(durationDays) || 1);
  if (rentalBasis === "MONTHLY") return Math.max(1, Math.ceil(safeDays / 30));
  if (rentalBasis === "WEEKLY") return Math.max(1, Math.ceil(safeDays / 7));
  return safeDays;
}

function round2(n: number): number {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function computeQuotationEstimate(
  rawLines: QuotationLineInput[],
  taxRatePercent = 18
): ComputedQuotationEstimate {
  const safeTaxRate = Math.max(0, Number(taxRatePercent) || 0);
  let buySubtotal = 0;
  let rentSubtotal = 0;
  let securityDeposit = 0;
  let hasQuoteOnlyItems = false;

  const lines: ComputedQuotationLine[] = rawLines.map((line) => {
    const qty = Math.max(1, Math.round(Number(line.quantity) || 1));
    const multiplier =
      line.mode === "RENT"
        ? calculateBillingMultiplier(line.rentalBasis ?? "DAILY", line.durationDays ?? 1)
        : 1;
    const unit = line.unitPrice !== null && Number.isFinite(Number(line.unitPrice))
      ? Number(line.unitPrice)
      : null;
    const lineSubtotal = unit !== null ? round2(unit * qty * multiplier) : null;
    if (lineSubtotal === null) {
      hasQuoteOnlyItems = true;
    } else if (line.mode === "BUY") {
      buySubtotal = round2(buySubtotal + lineSubtotal);
    } else {
      rentSubtotal = round2(rentSubtotal + lineSubtotal);
    }
    const lineDeposit =
      line.mode === "RENT" && line.securityDeposit && Number(line.securityDeposit) > 0
        ? round2(Number(line.securityDeposit) * qty)
        : 0;
    securityDeposit = round2(securityDeposit + lineDeposit);
    return {
      ...line,
      quantity: qty,
      multiplier,
      lineSubtotal,
      lineDeposit,
    };
  });

  const subtotal = round2(buySubtotal + rentSubtotal);
  const taxAmount = round2((subtotal * safeTaxRate) / 100);
  const estimatedTotal = round2(subtotal + taxAmount + securityDeposit);

  const rentTax = round2((rentSubtotal * safeTaxRate) / 100);
  const rentDeposits = round2(
    lines
      .filter((l) => l.mode === "RENT")
      .reduce((sum, l) => sum + l.lineDeposit, 0)
  );
  const rentalPortionWithTax = round2(rentSubtotal + rentTax + rentDeposits);

  return {
    lines,
    buySubtotal,
    rentSubtotal,
    subtotal,
    taxRatePercent: safeTaxRate,
    taxAmount,
    securityDeposit,
    estimatedTotal,
    hasQuoteOnlyItems,
    rentalPortionWithTax,
    rentalAdvanceAmount: 0,
    rentalBalanceAmount: 0,
  };
}
