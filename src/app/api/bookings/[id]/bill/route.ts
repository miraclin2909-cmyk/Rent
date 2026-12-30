import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getSession, isAdminRole } from "@/lib/auth";
import { getAllSettings } from "@/lib/settings";
import { calculatePaymentSummary } from "@/lib/payment-options";
import { generateBillPdf, type PdfBillData } from "@/lib/pdf-documents";
import { renderBillHtml } from "@/lib/html-documents";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const [customerSession, adminSession] = await Promise.all([
    getSession().catch(() => null),
    getAdminSession().catch(() => null),
  ]);
  if (!customerSession && !adminSession) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(request.url);
  const paymentId = url.searchParams.get("paymentId")?.trim() || null;
  const format = url.searchParams.get("format")?.toLowerCase() || "pdf";
  const isDownload = url.searchParams.get("download") !== "0";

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
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const isAuthorized = Boolean(
    (adminSession && isAdminRole(adminSession.role)) ||
      (customerSession &&
        (booking.userId === customerSession.userId || isAdminRole(customerSession.role)))
  );
  if (!isAuthorized) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  if (!booking.quotation) {
    return NextResponse.json(
      { error: "Bill is not available yet because no quotation has been issued." },
      { status: 400 }
    );
  }

  const allVerified = booking.payments.filter((p) => p.status === "PAYMENT_VERIFIED");
  const filteredVerified = paymentId
    ? allVerified.filter((p) => p.id === paymentId)
    : allVerified;

  if (filteredVerified.length === 0) {
    return NextResponse.json(
      { error: "Bill is available only after payment is verified." },
      { status: 400 }
    );
  }

  const summary = calculatePaymentSummary(
    Number(booking.quotation.totalPayable),
    booking.payments.map((p) => ({ amount: Number(p.amount), status: p.status }))
  );

  const { company } = await getAllSettings();
  const isSingle = Boolean(paymentId);
  const receiptIdx = isSingle
    ? Math.max(1, allVerified.findIndex((p) => p.id === paymentId) + 1)
    : 0;
  const invoiceNumber = isSingle
    ? `RCP-${booking.requestCode}-${receiptIdx}`
    : `INV-${booking.requestCode}`;

  const latestVerifiedDate =
    filteredVerified[filteredVerified.length - 1]?.verifiedAt ??
    filteredVerified[filteredVerified.length - 1]?.updatedAt ??
    new Date();

  const billData: PdfBillData = {
    invoiceNumber,
    requestCode: booking.requestCode,
    bookingType: booking.bookingType,
    isFullyPaid: summary.isFullyPaid,
    isSinglePaymentReceipt: isSingle,
    issuedAt: latestVerifiedDate,
    company,
    customer: {
      name: booking.customerName,
      email: booking.customerEmail,
      phone: booking.customerPhone,
      address: booking.deliveryAddress,
      city: booking.city,
      state: booking.state,
      postalCode: booking.postalCode,
    },
    rentalPeriod: booking.rentalDetail
      ? {
          startDate: booking.rentalDetail.startDate.toISOString(),
          endDate: booking.rentalDetail.endDate.toISOString(),
          durationDays: booking.rentalDetail.durationDays,
        }
      : null,
    items: booking.items.map((i) => ({
      sku: i.product.sku,
      name: i.product.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice !== null ? Number(i.unitPrice) : null,
      deposit: i.securityDeposit !== null ? Number(i.securityDeposit) : 0,
      lineTotal: i.lineTotal !== null ? Number(i.lineTotal) : null,
    })),
    quotation: {
      subtotal: Number(booking.quotation.subtotal),
      taxAmount: Number(booking.quotation.taxAmount),
      deliveryCharge: Number(booking.quotation.deliveryCharge),
      securityDeposit: Number(booking.quotation.securityDeposit),
      discountAmount: Number(booking.quotation.discountAmount),
      totalPayable: Number(booking.quotation.totalPayable),
    },
    verifiedPayments: filteredVerified.map((p) => ({
      date: (p.verifiedAt ?? p.createdAt).toISOString(),
      method: p.method,
      reference: p.transactionReference || "—",
      amount: Number(p.amount),
      remarks: p.remarks,
    })),
    totalVerifiedPaid: summary.verifiedPaid,
    remainingBalance: summary.remainingBalance,
  };

  const safeFile = invoiceNumber.replace(/[^A-Za-z0-9_-]/g, "_");

  if (format === "html") {
    const pdfQuery = paymentId
      ? `?paymentId=${encodeURIComponent(paymentId)}&download=1`
      : "?download=1";
    const html = renderBillHtml(billData, {
      backHref: `/my-bookings/${encodeURIComponent(booking.id)}/bill${
        paymentId ? `?paymentId=${encodeURIComponent(paymentId)}` : ""
      }`,
      pdfUrl: `/api/bookings/${encodeURIComponent(booking.id)}/bill${pdfQuery}`,
    });
    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        ...(url.searchParams.get("download") === "1"
          ? { "Content-Disposition": `attachment; filename="${safeFile}.html"` }
          : {}),
        "Cache-Control": "no-store",
      },
    });
  }

  const pdfBytes = await generateBillPdf(billData);
  return new NextResponse(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${safeFile}.pdf"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
