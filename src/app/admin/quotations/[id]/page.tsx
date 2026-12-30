import { notFound, redirect } from "next/navigation";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import { AdminQuotationDetailClient } from "@/components/AdminQuotationDetailClient";
import { getQuotationRequestById } from "@/lib/quotation-requests-store";
import { computeDailyRentalRateForSize } from "@/lib/product-dimensions";
import { getProductDimensionConfig } from "@/lib/product-dimensions-server";

export const dynamic = "force-dynamic";

export default async function AdminQuotationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect(`/admin/login?next=${encodeURIComponent(`/admin/quotations/${id}`)}`);
  }

  const rawQuotation = await getQuotationRequestById(id);
  if (!rawQuotation) {
    notFound();
  }

  let quotation = rawQuotation;
  if (rawQuotation.requestType === "RENTAL" && rawQuotation.productId) {
    const dimConfig = await getProductDimensionConfig(rawQuotation.productId);
    const stdOpt = dimConfig.options[0] ?? null;
    if (stdOpt && (rawQuotation.standardUnitsCount ?? 1) !== 1 && rawQuotation.requestedWidth && rawQuotation.requestedHeight) {
      const rateForProduct = computeDailyRentalRateForSize({
        width: rawQuotation.requestedWidth,
        height: rawQuotation.requestedHeight,
        unit: rawQuotation.measurementUnit === "mm" ? "mm" : "ft",
      });
      const ratio = rawQuotation.standardUnitsCount ?? 1;
      quotation = {
        ...rawQuotation,
        standardWidthFt: rawQuotation.requestedWidth,
        standardHeightFt: rawQuotation.requestedHeight,
        standardUnitsCount: 1,
        dailyRatePerStandardUnit: rateForProduct,
        confirmedDailyRate:
          rawQuotation.confirmedDailyRate !== null
            ? Math.round((rawQuotation.confirmedDailyRate * ratio + Number.EPSILON) * 100) / 100
            : null,
      };
    }
  }

  return (
    <AdminShell
      title={`Quotation ${quotation.requestCode}`}
      subtitle={`Review ${quotation.requestType === "PURCHASE" ? "purchase" : "rental"} quotation request from ${quotation.customerName}`}
    >
      <AdminQuotationDetailClient initialQuotation={quotation} />
    </AdminShell>
  );
}
