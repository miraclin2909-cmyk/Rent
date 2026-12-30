import { redirect } from "next/navigation";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import { AdminQuotationRequestsClient } from "@/components/AdminQuotationRequestsClient";
import { listQuotationRequests } from "@/lib/quotation-requests-store";

export const dynamic = "force-dynamic";

export default async function AdminQuotationRequestsPage() {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/quotations");
  }

  const initialQuotations = await listQuotationRequests();

  return (
    <AdminShell
      title="Quotation Requests"
      subtitle="Review and confirm customer purchase and rental quotation requests"
    >
      <AdminQuotationRequestsClient initialQuotations={initialQuotations} />
    </AdminShell>
  );
}
