import { notFound, redirect } from "next/navigation";
import { getAdminSession, getSession, isAdminRole } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { BookingDetailClient } from "@/components/BookingDetailClient";
import { loadBookingDetailById } from "@/lib/booking-detail";
import type { OnlinePaymentMethod, PaymentPlan } from "@/lib/payment-options";

export const dynamic = "force-dynamic";

const VALID_METHODS = new Set<OnlinePaymentMethod>([
  "UPI",
  "BANK_NEFT_RTGS",
  "CARD_GATEWAY",
  "MANUAL_TRANSFER",
]);

export default async function BookingDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [customerSession, adminSession] = await Promise.all([
    getSession().catch(() => null),
    getAdminSession().catch(() => null),
  ]);
  const { id } = await params;

  if (!customerSession && !adminSession) {
    redirect(`/login?next=${encodeURIComponent(`/my-bookings/${id}`)}`);
  }

  const booking = await loadBookingDetailById(id);
  if (!booking) {
    notFound();
  }

  const isAuthorized = Boolean(
    (adminSession && isAdminRole(adminSession.role)) ||
      (customerSession &&
        (isAdminRole(customerSession.role) || booking.userId === customerSession.userId))
  );
  if (!isAuthorized) {
    notFound();
  }

  const sp = await searchParams;
  const initialPlan: PaymentPlan = "FULL";
  const methodRaw = (
    typeof sp.method === "string" ? sp.method.toUpperCase() : ""
  ) as OnlinePaymentMethod;
  const initialMethod: OnlinePaymentMethod = VALID_METHODS.has(methodRaw)
    ? methodRaw
    : "UPI";
  const initialPaymentSubmitted = sp.paymentSubmitted === "1";
  const initialPaymentError =
    typeof sp.paymentError === "string" ? sp.paymentError : "";

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-10">
        <BookingDetailClient
          initialBooking={booking}
          initialPlan={initialPlan}
          initialMethod={initialMethod}
          initialPaymentSubmitted={initialPaymentSubmitted}
          initialPaymentError={initialPaymentError}
        />
      </main>
      <Footer />
    </div>
  );
}
