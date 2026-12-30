import { NextResponse } from "next/server";
import { loadQuotationFromParams } from "@/lib/quotation-loader";
import { generateQuotationPdf } from "@/lib/pdf-documents";
import { renderQuotationHtml } from "@/lib/html-documents";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sp: Record<string, string | undefined> = {};
  url.searchParams.forEach((value, key) => {
    sp[key] = value;
  });

  const loaded = await loadQuotationFromParams(sp);
  if (loaded.error || !loaded.data) {
    return NextResponse.json(
      { error: loaded.error?.message ?? "Unable to generate quotation." },
      { status: loaded.error?.status ?? 400 }
    );
  }

  const format = sp.format?.toLowerCase() || "pdf";
  const safeFile = loaded.data.referenceCode.replace(/[^A-Za-z0-9_-]/g, "_");

  if (format === "html") {
    const htmlBackHref =
      sp.from === "admin" && sp.bookingId
        ? `/admin/bookings/${encodeURIComponent(sp.bookingId)}/quotation`
        : `/quotation?${loaded.downloadQuery}`;
    const html = renderQuotationHtml(loaded.data, {
      backHref: htmlBackHref,
      pdfUrl: `/api/quotation/preview?${loaded.downloadQuery}&download=1`,
    });
    return new NextResponse(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        ...(sp.download === "1"
          ? { "Content-Disposition": `attachment; filename="${safeFile}.html"` }
          : {}),
        "Cache-Control": "no-store",
      },
    });
  }

  const pdfBytes = await generateQuotationPdf(loaded.data);
  const isDownload = sp.download !== "0";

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
