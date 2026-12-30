import { notFound, redirect } from "next/navigation";
import { getAdminSession, getSession, isAdminRole } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { CustomerQuotationDetailClient } from "@/components/CustomerQuotationDetailClient";
import { getQuotationRequestById } from "@/lib/quotation-requests-store";
import { DEFAULT_RENTAL_SETTINGS, getSetting, type RentalSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function CustomerQuotationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [customerSession, adminSession] = await Promise.all([
    getSession().catch(() => null),
    getAdminSession().catch(() => null),
  ]);

  if (!customerSession && !adminSession) {
    redirect(`/login?next=${encodeURIComponent(`/my-quotations/${id}`)}`);
  }

  const [quotation, rentalSettings] = await Promise.all([
    getQuotationRequestById(id),
    getSetting<RentalSettings>("rental", DEFAULT_RENTAL_SETTINGS),
  ]);

  if (!quotation) {
    notFound();
  }

  const isAuthorized = Boolean(
    (adminSession && isAdminRole(adminSession.role)) ||
      (customerSession &&
        (isAdminRole(customerSession.role) || quotation.userId === customerSession.userId))
  );

  if (!isAuthorized) {
    notFound();
  }

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <main className="flex-1 mx-auto w-full max-w-[1380px] px-4 sm:px-6 lg:px-8 py-10">
        <CustomerQuotationDetailClient
          initialQuotation={quotation}
          defaultRentalTerms={rentalSettings.defaultRentalTerms}
        />
      </main>
      <Footer />
    </div>
  );
}
