import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { buildAdminReport, parseReportPeriod } from "@/lib/reports-data";
import { handleApiError } from "@/lib/api-utils";

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const period = parseReportPeriod(searchParams.get("period"));
    const format = searchParams.get("format");

    const report = await buildAdminReport(period);

    if (format === "csv") {
      const header = [
        "Request ID",
        "Type",
        "Customer",
        "Email",
        "Product SKU",
        "Product Name",
        "Quantity",
        "Status",
        "Payment Status",
        "Total Payable",
        "Created At",
      ];
      const rows = report.rows.map((r) => [
        r.requestCode,
        r.bookingType,
        `"${r.customerName.replace(/"/g, '""')}"`,
        r.customerEmail,
        r.productSku,
        `"${r.productName.replace(/"/g, '""')}"`,
        String(r.quantity),
        r.status,
        r.paymentStatus,
        r.totalPayable !== null ? String(r.totalPayable) : "",
        r.createdAt,
      ]);
      const csv = [header.join(","), ...rows.map((r) => r.join(","))].join("\n");
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="bookings-report-${period}.csv"`,
        },
      });
    }

    return NextResponse.json(report);
  } catch (error) {
    return handleApiError(error);
  }
}
