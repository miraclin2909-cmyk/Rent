import { differenceInCalendarDays } from "date-fns";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getSession, isAdminRole } from "@/lib/auth";
import { loadCurrentSessionCart } from "@/lib/cart-server";
import { getAllSettings } from "@/lib/settings";
import { computeQuotationEstimate, type QuotationLineInput } from "@/lib/quotation-calc";
import {
  BASE_AMOUNT_INR,
  appendMeasurementParams,
  computeMeasurementPricing,
  parseMeasurementsFromParams,
} from "@/lib/measurements";
import { formatDate } from "@/lib/format";
import type { PdfQuotationData } from "@/lib/pdf-documents";

export interface LoadedQuotationResult {
  error?: { message: string; status: number };
  data?: PdfQuotationData;
  backHref: string;
  downloadQuery: string;
}

export async function loadQuotationFromParams(
  sp: Record<string, string | undefined>
): Promise<LoadedQuotationResult> {
  const { company, payment } = await getAllSettings();
  const [customerSession, adminSession] = await Promise.all([
    getSession().catch(() => null),
    getAdminSession().catch(() => null),
  ]);
  const taxRatePercent = payment.defaultTaxRatePercent;

  // Case 1: Existing booking quotation (official if approved, else computed estimate)
  if (sp.bookingId) {
    if (!customerSession && !adminSession) {
      return {
        error: { message: "Please sign in to view this quotation.", status: 401 },
        backHref: "/login",
        downloadQuery: "",
      };
    }
    const booking = await prisma.bookingRequest.findFirst({
      where: { OR: [{ id: sp.bookingId }, { requestCode: sp.bookingId }] },
      include: {
        items: { include: { product: { select: { sku: true, name: true, rentalBasis: true } } } },
        rentalDetail: true,
        quotation: true,
      },
    });
    if (!booking) {
      return {
        error: { message: "Booking not found.", status: 404 },
        backHref: "/my-bookings",
        downloadQuery: "",
      };
    }
    const isAdminViewer = Boolean(
      (adminSession && isAdminRole(adminSession.role)) ||
        (customerSession && isAdminRole(customerSession.role))
    );
    const isAuthorized = Boolean(
      isAdminViewer || (customerSession && booking.userId === customerSession.userId)
    );
    if (!isAuthorized) {
      return {
        error: { message: "You are not authorized to view this quotation.", status: 403 },
        backHref: "/my-bookings",
        downloadQuery: "",
      };
    }

    if (
      !isAdminViewer &&
      ["PENDING_ADMIN_VERIFICATION", "REJECTED", "CANCELLED"].includes(booking.status)
    ) {
      return {
        error: {
          message:
            "Your quotation is pending administrator approval. Preview and download will be available once the admin sends your quotation.",
          status: 403,
        },
        backHref: `/my-bookings/${booking.id}`,
        downloadQuery: "",
      };
    }

    const periodLabel = booking.rentalDetail
      ? `${formatDate(booking.rentalDetail.startDate)} - ${formatDate(booking.rentalDetail.endDate)} (${booking.rentalDetail.durationDays}d)`
      : "One-time purchase";

    const customMatch = booking.notes?.match(/\[Custom Measurements:\s*([^\]]+)\]/);
    const rawCustomText = customMatch ? customMatch[1].trim() : null;
    const bookingCustomLabel = rawCustomText
      ? rawCustomText.replace(/\s*\([^)]*\)\s*/g, " ").split("|")[0].trim()
      : null;

    const rawLines = booking.items.map((item) => ({
      sku: item.product.sku,
      name: item.product.name,
      mode: booking.bookingType,
      quantity: item.quantity,
      periodLabel,
      unitPrice: item.unitPrice !== null ? Number(item.unitPrice) : null,
      deposit: item.securityDeposit !== null ? Number(item.securityDeposit) : 0,
      lineSubtotal: item.lineTotal !== null ? Number(item.lineTotal) : null,
      specificationsLabel: bookingCustomLabel,
    }));

    const subtotal = booking.quotation
      ? Number(booking.quotation.subtotal)
      : rawLines.reduce((s, l) => s + (l.lineSubtotal ?? 0), 0);
    const taxAmount = booking.quotation
      ? Number(booking.quotation.taxAmount)
      : Math.round((subtotal * taxRatePercent) / 100);
    const deliveryCharge = booking.quotation ? Number(booking.quotation.deliveryCharge) : 0;
    const securityDeposit = booking.quotation
      ? Number(booking.quotation.securityDeposit)
      : rawLines.reduce((s, l) => s + l.deposit, 0);
    const discountAmount = booking.quotation ? Number(booking.quotation.discountAmount) : 0;
    const totalPayable = booking.quotation
      ? Number(booking.quotation.totalPayable)
      : subtotal + taxAmount + deliveryCharge + securityDeposit - discountAmount;

    const estimateForSplit =
      booking.bookingType === "RENT"
        ? computeQuotationEstimate(
            booking.items.map((i) => ({
              mode: "RENT" as const,
              sku: i.product.sku,
              name: i.product.name,
              quantity: i.quantity,
              unitPrice: i.unitPrice !== null ? Number(i.unitPrice) : null,
              rentalBasis: i.product.rentalBasis,
              durationDays: booking.rentalDetail?.durationDays ?? 1,
              securityDeposit: i.securityDeposit !== null ? Number(i.securityDeposit) : 0,
            })),
            taxRatePercent
          )
        : null;

    return {
      backHref:
        sp.from === "admin" ||
        (adminSession &&
          isAdminRole(adminSession.role) &&
          !(customerSession && booking.userId === customerSession.userId))
          ? `/admin/bookings/${booking.id}`
          : `/my-bookings/${booking.id}`,
      downloadQuery: `bookingId=${encodeURIComponent(booking.id)}`,
      data: {
        referenceCode: `QUO-${booking.requestCode}`,
        isOfficial: Boolean(booking.quotation),
        bookingTypeLabel: booking.bookingType === "RENT" ? "Equipment Rental" : "Product Purchase",
        issuedAt: booking.quotation?.issuedAt ?? booking.createdAt,
        validUntil: booking.quotation?.paymentDeadline ?? null,
        company,
        paymentSettings: payment,
        customer: {
          name: booking.customerName,
          email: booking.customerEmail,
          phone: booking.customerPhone,
          address: `${booking.deliveryAddress}, ${booking.city}, ${booking.state} ${booking.postalCode}`,
        },
        lines: rawLines,
        subtotal,
        taxRatePercent,
        taxAmount,
        deliveryCharge,
        securityDeposit,
        discountAmount,
        totalPayable,
        rentalAdvanceAmount: undefined,
        rentalBalanceAmount: undefined,
        notes:
          (booking.quotation?.notes ?? booking.notes)
            ?.replace(/\[Custom Measurements:[^\]]*\]\s*/g, "")
            .replace(/\|\s*Formula:.*$/i, "")
            .trim() || null,
        paymentInstructions: booking.quotation?.paymentInstructions ?? payment.defaultInstructions,
        hasQuoteOnlyItems: estimateForSplit?.hasQuoteOnlyItems ?? false,
      },
    };
  }

  // Case 2: Pre-order quotation from unified Cart (admin review only)
  if (sp.source === "cart") {
    const isAdminViewer = Boolean(
      (adminSession && isAdminRole(adminSession.role)) ||
        (customerSession && isAdminRole(customerSession.role))
    );
    if (!isAdminViewer) {
      return {
        error: {
          message:
            "Please submit a quotation request first. Preview and download will be available once the administrator sends your quotation.",
          status: 403,
        },
        backHref: "/cart",
        downloadQuery: "",
      };
    }
    const cartItems = await loadCurrentSessionCart().catch(() => []);
    if (cartItems.length === 0) {
      return {
        error: { message: "Your cart is empty. Add items to generate a quotation.", status: 400 },
        backHref: "/cart",
        downloadQuery: "source=cart",
      };
    }

    const calcInputs: QuotationLineInput[] = cartItems.map((item) => {
      const days =
        item.mode === "RENT" && item.startDate && item.endDate
          ? Math.max(
              1,
              differenceInCalendarDays(new Date(item.endDate), new Date(item.startDate))
            )
          : 1;
      return {
        mode: item.mode,
        sku: item.sku,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        rentalBasis: item.rentalBasis,
        durationDays: days,
        startDate: item.startDate,
        endDate: item.endDate,
        securityDeposit: item.securityDeposit,
      };
    });

    const computed = computeQuotationEstimate(calcInputs, taxRatePercent);
    const hasBuy = cartItems.some((i) => i.mode === "BUY");
    const hasRent = cartItems.some((i) => i.mode === "RENT");
    const refStamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");

    return {
      backHref: "/cart",
      downloadQuery: "source=cart",
      data: {
        referenceCode: `EST-CART-${refStamp}`,
        isOfficial: false,
        bookingTypeLabel:
          hasBuy && hasRent ? "Purchase & Rental (Cart)" : hasRent ? "Equipment Rental" : "Product Purchase",
        issuedAt: new Date(),
        validUntil: new Date(Date.now() + 7 * 86_400_000),
        company,
        paymentSettings: payment,
        customer: customerSession
          ? { name: customerSession.fullName, email: customerSession.email }
          : { name: "Guest Customer" },
        lines: computed.lines.map((l) => ({
          sku: l.sku,
          name: l.name,
          mode: l.mode,
          quantity: l.quantity,
          periodLabel:
            l.mode === "RENT" && l.startDate && l.endDate
              ? `${formatDate(l.startDate)} - ${formatDate(l.endDate)}`
              : "One-time purchase",
          unitPrice: l.unitPrice,
          deposit: l.lineDeposit,
          lineSubtotal: l.lineSubtotal,
        })),
        subtotal: computed.subtotal,
        taxRatePercent: computed.taxRatePercent,
        taxAmount: computed.taxAmount,
        deliveryCharge: 0,
        securityDeposit: computed.securityDeposit,
        discountAmount: 0,
        totalPayable: computed.estimatedTotal,
        hasQuoteOnlyItems: computed.hasQuoteOnlyItems,
        rentalAdvanceAmount: hasRent ? computed.rentalAdvanceAmount : undefined,
        rentalBalanceAmount: hasRent ? computed.rentalBalanceAmount : undefined,
      },
    };
  }

  // Case 3: Pre-order quotation for a single Product (admin review only)
  const isAdminViewer = Boolean(
    (adminSession && isAdminRole(adminSession.role)) ||
      (customerSession && isAdminRole(customerSession.role))
  );
  const productId = sp.productId?.trim();
  if (!productId) {
    return {
      error: { message: "Specify a product, cart, or booking to preview a quotation.", status: 400 },
      backHref: "/products",
      downloadQuery: "",
    };
  }
  if (!isAdminViewer) {
    return {
      error: {
        message:
          "Please request a quotation first. Preview and download will be available once the administrator sends your quotation.",
        status: 403,
      },
      backHref: `/products/${encodeURIComponent(productId)}`,
      downloadQuery: "",
    };
  }

  const product = await prisma.product.findFirst({
    where: { isActive: true, OR: [{ id: productId }, { slug: productId }] },
    select: {
      id: true,
      sku: true,
      name: true,
      slug: true,
      buyPrice: true,
      rentPrice: true,
      rentalBasis: true,
      securityDeposit: true,
      buyEnabled: true,
      rentEnabled: true,
    },
  });

  if (!product) {
    return {
      error: { message: "Product not found.", status: 404 },
      backHref: "/products",
      downloadQuery: "",
    };
  }

  const mode: "BUY" | "RENT" = sp.mode?.toUpperCase() === "RENT" ? "RENT" : "BUY";
  const quantity = Math.max(1, Math.min(1000, Math.round(Number(sp.qty || sp.quantity) || 1)));
  const hasExplicitDates = Boolean(sp.start && sp.end);
  const startDate = sp.start || "";
  const endDate = sp.end || "";
  const durationDays =
    mode === "RENT" && hasExplicitDates
      ? Math.max(1, differenceInCalendarDays(new Date(endDate), new Date(startDate)) || 1)
      : 1;

  const rawMeasurements = mode === "RENT" ? parseMeasurementsFromParams(sp) : null;
  const measurementPricing =
    mode === "RENT" ? computeMeasurementPricing(rawMeasurements) : null;
  const isCustomSize = Boolean(mode === "RENT" && measurementPricing);

  const baseProductUnitPrice =
    mode === "BUY"
      ? product.buyPrice !== null
        ? Number(product.buyPrice)
        : null
      : BASE_AMOUNT_INR;

  // For RENT, when customer supplies width & height, calculate authoritatively from 1.05 × 0.54 ft = ₹125 standard
  const effectiveUnitPrice =
    mode === "RENT" && measurementPricing
      ? measurementPricing.unitPrice
      : baseProductUnitPrice;

  const baseDeposit =
    mode === "RENT" && product.securityDeposit !== null
      ? Number(product.securityDeposit)
      : 0;

  const computed = computeQuotationEstimate(
    [
      {
        mode,
        sku: product.sku,
        name: product.name,
        quantity,
        unitPrice: effectiveUnitPrice,
        rentalBasis: mode === "RENT" && hasExplicitDates ? product.rentalBasis : "DAILY",
        durationDays,
        startDate: mode === "RENT" && hasExplicitDates ? startDate : undefined,
        endDate: mode === "RENT" && hasExplicitDates ? endDate : undefined,
        securityDeposit: baseDeposit,
      },
    ],
    taxRatePercent
  );

  const q = new URLSearchParams({
    productId: product.id,
    mode,
    qty: String(quantity),
  });
  if (mode === "RENT") {
    if (hasExplicitDates) {
      q.set("start", startDate);
      q.set("end", endDate);
    }
    appendMeasurementParams(q, rawMeasurements);
  }

  const backParams = new URLSearchParams();
  if (mode === "BUY") backParams.set("action", "buy");
  if (mode === "RENT") appendMeasurementParams(backParams, rawMeasurements);
  const backQuery = backParams.toString();

  return {
    backHref: `/products/${product.slug}${backQuery ? `?${backQuery}` : ""}${
      mode === "BUY"
        ? "#buy-now"
        : isCustomSize
        ? "#customize-measurements"
        : "#schedule-rental"
    }`,
    downloadQuery: q.toString(),
    data: {
      referenceCode: `EST-${product.sku}-${mode}${isCustomSize ? "-CUSTOM" : ""}`,
      isOfficial: false,
      bookingTypeLabel: `${mode === "RENT" ? "Equipment Rental" : "Product Purchase"}${
        isCustomSize ? " (Customized Size)" : ""
      }`,
      issuedAt: new Date(),
      validUntil: new Date(Date.now() + 7 * 86_400_000),
      company,
      paymentSettings: payment,
      customer: customerSession
        ? { name: customerSession.fullName, email: customerSession.email }
        : { name: "Guest Customer" },
      lines: computed.lines.map((l) => ({
        sku: l.sku,
        name: l.name,
        mode: l.mode,
        quantity: l.quantity,
        periodLabel:
          mode === "RENT"
            ? hasExplicitDates
              ? `${formatDate(startDate)} - ${formatDate(endDate)} (${durationDays}d)`
              : "Standard unit pricing (qty based)"
            : "One-time purchase",
        unitPrice: l.unitPrice,
        deposit: l.lineDeposit,
        lineSubtotal: l.lineSubtotal,
        specificationsLabel: isCustomSize ? measurementPricing!.displayLabel : null,
      })),
      subtotal: computed.subtotal,
      taxRatePercent: computed.taxRatePercent,
      taxAmount: computed.taxAmount,
      deliveryCharge: 0,
      securityDeposit: computed.securityDeposit,
      discountAmount: 0,
      totalPayable: computed.estimatedTotal,
      hasQuoteOnlyItems: computed.hasQuoteOnlyItems,
      rentalAdvanceAmount: mode === "RENT" ? computed.rentalAdvanceAmount : undefined,
      rentalBalanceAmount: mode === "RENT" ? computed.rentalBalanceAmount : undefined,
      notes: isCustomSize
        ? `Measurements: ${measurementPricing!.displayLabel} | Quantity: ${quantity} | Unit Price: INR ${measurementPricing!.unitPrice.toFixed(
            2
          )} | Subtotal: INR ${computed.subtotal.toFixed(2)}`
        : null,
    },
  };
}
