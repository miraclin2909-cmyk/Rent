import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import {
  AdminPaymentsClient,
  type AdminPaymentRow,
} from "@/components/AdminPaymentsClient";

export const dynamic = "force-dynamic";

export default async function AdminPaymentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/payments");
  }

  const sp = await searchParams;
  const initialNotice =
    sp.verified === "1"
      ? "Payment verified, inventory committed, and booking confirmed!"
      : sp.rejected === "1"
      ? "Payment rejected. Booking remains unconfirmed."
      : "";
  const initialError = typeof sp.payError === "string" ? sp.payError : "";

  const rows = await prisma.payment.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      proofs: { select: { id: true, fileUrl: true, fileName: true } },
      bookingRequest: {
        select: {
          id: true,
          requestCode: true,
          bookingType: true,
          customerName: true,
          customerEmail: true,
        },
      },
    },
  });

  const initialPayments: AdminPaymentRow[] = rows.map((p) => ({
    id: p.id,
    amount: Number(p.amount),
    method: p.method,
    status: p.status,
    transactionReference: p.transactionReference,
    remarks: p.remarks,
    createdAt: p.createdAt.toISOString(),
    verifiedAt: p.verifiedAt ? p.verifiedAt.toISOString() : null,
    proofs: p.proofs,
    bookingRequest: p.bookingRequest,
  }));

  return (
    <AdminShell
      title="Payments"
      subtitle="Track pending and completed payments, verify customer references, and confirm bookings"
    >
      <AdminPaymentsClient
        initialPayments={initialPayments}
        initialNotice={initialNotice}
        initialError={initialError}
      />
    </AdminShell>
  );
}
