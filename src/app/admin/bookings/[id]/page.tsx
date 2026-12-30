import { notFound, redirect } from "next/navigation";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import { AdminBookingDetailClient } from "@/components/AdminBookingDetailClient";
import {
  loadBookingAvailabilityChecks,
  loadBookingDetailById,
} from "@/lib/booking-detail";

export const dynamic = "force-dynamic";

export default async function AdminBookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAdminSession();
  const { id } = await params;

  if (!session || !isAdminRole(session.role)) {
    redirect(`/admin/login?next=${encodeURIComponent(`/admin/bookings/${id}`)}`);
  }

  const booking = await loadBookingDetailById(id);
  if (!booking) {
    notFound();
  }

  const checks = await loadBookingAvailabilityChecks(booking);
  const sp = await searchParams;
  const initialNotified = sp.notified === "1";
  const initialNotifyError =
    typeof sp.notifyError === "string" ? sp.notifyError : "";
  const initialFulfilmentUpdated = sp.fulfilmentUpdated === "1";
  const initialFulfilmentError =
    typeof sp.fulfilmentError === "string" ? sp.fulfilmentError : "";

  return (
    <AdminShell
      title={`Booking ${booking.requestCode}`}
      subtitle="Preview booking details, verify inventory availability, issue quotation, and notify customer"
    >
      <AdminBookingDetailClient
        initialBooking={booking}
        initialChecks={checks}
        initialNotified={initialNotified}
        initialNotifyError={initialNotifyError}
        initialFulfilmentUpdated={initialFulfilmentUpdated}
        initialFulfilmentError={initialFulfilmentError}
      />
    </AdminShell>
  );
}
