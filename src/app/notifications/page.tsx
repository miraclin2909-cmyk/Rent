import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  Bell,
  Building2,
  CheckCheck,
  CheckCircle2,
  CreditCard,
  FileText,
  Smartphone,
  Wallet,
  XCircle,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { DocumentDownloadButton } from "@/components/DocumentDownloadButton";
import { MarkNotificationsReadOnOpen } from "@/components/MarkNotificationsReadOnOpen";
import { formatCurrency, formatDateTime } from "@/lib/format";
import {
  calculatePaymentSummary,
  calculateRentalAdvance,
} from "@/lib/payment-options";
import {
  isQuotationNotificationType,
  listQuotationRequests,
  resolveQuotationForNotification,
  type QuotationRequestRecord,
} from "@/lib/quotation-requests-store";

export const dynamic = "force-dynamic";

type NotificationWithExtras = Awaited<
  ReturnType<typeof prisma.notification.findMany<{
    include: {
      bookingRequest: {
        select: {
          id: true;
          requestCode: true;
          bookingType: true;
          status: true;
          quotation: { select: { totalPayable: true } };
          payments: { select: { amount: true; status: true } };
        };
      };
    };
  }>>
>[number] & {
  quotationRequestId?: string | null;
  quotationRequestCode?: string | null;
};

export default async function NotificationsPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/notifications");
  }

  const [items, quotations] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: session.userId, channel: "IN_APP" },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        bookingRequest: {
          select: {
            id: true,
            requestCode: true,
            bookingType: true,
            status: true,
            quotation: { select: { totalPayable: true } },
            payments: { select: { amount: true, status: true } },
          },
        },
      },
    }) as Promise<NotificationWithExtras[]>,
    listQuotationRequests({ userId: session.userId }),
  ]);

  const qById = new Map<string, QuotationRequestRecord>();
  const qByCode = new Map<string, QuotationRequestRecord>();
  for (const q of quotations) {
    qById.set(q.id, q);
    qByCode.set(q.requestCode.toUpperCase(), q);
  }

  const hasUnread = items.some((n) => !n.isRead);

  return (
    <div className="min-h-screen flex flex-col">
      <Navbar />
      <MarkNotificationsReadOnOpen portal="customer" hasUnread={hasUnread} />
      <main className="flex-1 mx-auto w-full max-w-[960px] px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[12px] uppercase tracking-[0.14em] text-[#136c45] font-semibold mb-1">
              In-App Activity Feed
            </p>
            <h1 className="text-[30px] font-semibold text-[#0b2e22]">Notifications</h1>
          </div>
          {hasUnread && (
            <form method="POST" action="/api/notifications/read-all">
              <input type="hidden" name="returnTo" value="/notifications" />
              <button type="submit" className="btn-secondary !py-2">
                <CheckCheck className="w-4 h-4" />
                Mark all read
              </button>
            </form>
          )}
        </div>

        <div className="corner-card rounded-md bg-white overflow-hidden">
          {items.length === 0 ? (
            <div className="p-14 text-center">
              <Bell className="w-9 h-9 text-[#6c8779] mx-auto mb-3" />
              <p className="text-[16px] font-semibold">You are all caught up</p>
              <p className="text-[13px] text-[#4c695b] mt-1">
                Quotation decisions, booking approvals, admin responses, payment options, and
                shipment updates will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-black/[0.08]">
              {items.map((n) => {
                const br = n.bookingRequest;
                const linkedQuotation = resolveQuotationForNotification(n, qById, qByCode);
                const isQuotationNotif =
                  Boolean(linkedQuotation) &&
                  (isQuotationNotificationType(n.type) || !br);
                const isQuotationApproved =
                  isQuotationNotif &&
                  (n.type === "QUOTATION_APPROVED" ||
                    linkedQuotation?.status === "APPROVED_QUOTED");
                const isQuotationRejected =
                  isQuotationNotif &&
                  (n.type === "QUOTATION_REJECTED" ||
                    linkedQuotation?.status === "REJECTED");
                const isQuotationAccepted =
                  Boolean(linkedQuotation?.bookingRequestId) ||
                  linkedQuotation?.customerDecision === "ACCEPTED";

                const quotationHref = linkedQuotation
                  ? `/my-quotations/${linkedQuotation.id}`
                  : null;
                const bookingHref = br ? `/my-bookings/${br.id}` : null;
                const primaryCardHref = isQuotationNotif ? quotationHref : bookingHref;

                const isApprovedActionable =
                  !isQuotationNotif &&
                  Boolean(br) &&
                  (n.type === "BOOKING_APPROVED" || n.type === "PAYMENT_REQUESTED") &&
                  br?.status === "APPROVED_PAYMENT_PENDING";
                const isRejected =
                  n.type === "BOOKING_REJECTED" ||
                  n.type === "PAYMENT_REJECTED" ||
                  n.type === "QUOTATION_REJECTED";
                const isPaymentRejectedNotif = n.type === "PAYMENT_REJECTED";
                const totalPayable = br?.quotation ? Number(br.quotation.totalPayable) : 0;
                const paymentSummary =
                  br && totalPayable > 0
                    ? calculatePaymentSummary(
                        totalPayable,
                        br.payments.map((p) => ({
                          amount: Number(p.amount),
                          status: p.status,
                        }))
                      )
                    : null;
                const showBalanceCta =
                  !isQuotationNotif &&
                  Boolean(br && paymentSummary) &&
                  paymentSummary!.hasBalanceDue &&
                  !paymentSummary!.hasPendingSubmission &&
                  !isApprovedActionable &&
                  (n.type === "BOOKING_CONFIRMED" || n.type === "PAYMENT_VERIFIED");
                const rentSplit =
                  br?.bookingType === "RENT" && totalPayable > 0
                    ? calculateRentalAdvance(totalPayable)
                    : null;

                // Pure quotation notification: make the ENTIRE row clickable via Link
                if (isQuotationNotif && linkedQuotation && quotationHref) {
                  const qStatusBadge = isQuotationRejected
                    ? {
                        label: "Rejected — View Reason",
                        cls: "bg-red-50 text-red-800 border-red-200",
                      }
                    : isQuotationAccepted
                    ? {
                        label: "Accepted — Booking Created",
                        cls: "bg-emerald-100 text-emerald-900 border-emerald-300",
                      }
                    : linkedQuotation.customerDecision === "DECLINED"
                    ? {
                        label: "Declined",
                        cls: "bg-neutral-100 text-neutral-800 border-neutral-300",
                      }
                    : isQuotationApproved
                    ? {
                        label: "Approved — Ready to Book",
                        cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
                      }
                    : {
                        label: "Pending Admin Review",
                        cls: "bg-amber-50 text-amber-800 border-amber-200",
                      };

                  return (
                    <li
                      key={n.id}
                      className={`transition-colors ${
                        isQuotationRejected
                          ? "bg-red-50/60 hover:bg-red-50"
                          : !n.isRead
                          ? "bg-[#5fd194]/[0.08] hover:bg-[#5fd194]/[0.15]"
                          : "bg-white hover:bg-[#f2f7f4]"
                      }`}
                    >
                      <Link
                        href={quotationHref}
                        className="p-5 flex items-start gap-3.5 no-underline text-inherit block cursor-pointer"
                      >
                        <span
                          className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                            isQuotationRejected
                              ? "bg-red-600 border border-red-800"
                              : !n.isRead
                              ? "bg-[#5fd194] border border-[#0b2e22]"
                              : "bg-black/15"
                          }`}
                        />
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              {isQuotationRejected ? (
                                <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                              ) : isQuotationApproved ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 text-[#136c45] shrink-0" />
                              )}
                              <p
                                className={`text-[14px] font-semibold ${
                                  isQuotationRejected ? "text-red-900" : "text-[#0b2e22]"
                                }`}
                              >
                                {n.title}
                              </p>
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold border whitespace-nowrap ${qStatusBadge.cls}`}
                              >
                                {qStatusBadge.label}
                              </span>
                            </div>
                            <span className="text-[11px] text-[#5b7669] whitespace-nowrap">
                              {formatDateTime(n.createdAt)}
                            </span>
                          </div>

                          <p className="text-[13px] text-[#3d594c] leading-relaxed">{n.message}</p>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                            <span className="text-[12px] font-mono text-[#136c45] font-semibold inline-flex items-center gap-1">
                              {isQuotationRejected
                                ? `View Rejected Quotation ${linkedQuotation.requestCode}`
                                : isQuotationApproved && !isQuotationAccepted
                                ? `Review Quotation ${linkedQuotation.requestCode} & Proceed to Booking`
                                : `Open Quotation ${linkedQuotation.requestCode}`}
                              <ArrowRight className="w-3.5 h-3.5" />
                            </span>
                            {linkedQuotation.status === "APPROVED_QUOTED" &&
                              linkedQuotation.confirmedTotal !== null && (
                                <span className="text-[12px] font-semibold text-[#0b2e22]">
                                  Confirmed Total: {formatCurrency(linkedQuotation.confirmedTotal)}
                                </span>
                              )}
                          </div>
                        </div>
                      </Link>
                    </li>
                  );
                }

                // Booking / general notification
                return (
                  <li
                    key={n.id}
                    className={`p-5 transition-colors hover:bg-[#f2f7f4] ${
                      isPaymentRejectedNotif
                        ? "bg-red-50/70"
                        : !n.isRead
                        ? "bg-[#5fd194]/[0.08]"
                        : "bg-white"
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <span
                        className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                          isPaymentRejectedNotif
                            ? "bg-red-600 border border-red-800"
                            : !n.isRead
                            ? "bg-[#5fd194] border border-[#0b2e22]"
                            : "bg-black/15"
                        }`}
                      />
                      <div className="min-w-0 flex-1 space-y-2.5">
                        {primaryCardHref ? (
                          <Link
                            href={primaryCardHref}
                            className="block no-underline text-inherit space-y-1.5 group"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {isRejected ? (
                                  <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                                ) : isApprovedActionable ? (
                                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                ) : null}
                                <p
                                  className={`text-[14px] font-semibold group-hover:underline ${
                                    isPaymentRejectedNotif ? "text-red-900" : "text-[#0b2e22]"
                                  }`}
                                >
                                  {n.title}
                                </p>
                              </div>
                              <span className="text-[11px] text-[#5b7669] whitespace-nowrap">
                                {formatDateTime(n.createdAt)}
                              </span>
                            </div>
                            <p className="text-[13px] text-[#3d594c] leading-relaxed">
                              {n.message}
                            </p>
                          </Link>
                        ) : (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                {isRejected ? (
                                  <XCircle className="w-4 h-4 text-red-600 shrink-0" />
                                ) : null}
                                <p
                                  className={`text-[14px] font-semibold ${
                                    isPaymentRejectedNotif ? "text-red-900" : "text-[#0b2e22]"
                                  }`}
                                >
                                  {n.title}
                                </p>
                              </div>
                              <span className="text-[11px] text-[#5b7669] whitespace-nowrap">
                                {formatDateTime(n.createdAt)}
                              </span>
                            </div>
                            <p className="text-[13px] text-[#3d594c] leading-relaxed">
                              {n.message}
                            </p>
                          </div>
                        )}

                        {/* Remaining Balance Payment CTA after verified Advance */}
                        {showBalanceCta && br && paymentSummary && (
                          <div className="rounded-md border border-amber-200 bg-amber-50/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-amber-900">
                                Remaining Balance Due
                              </p>
                              <p className="text-[12.5px] text-amber-950 mt-0.5">
                                Advance paid: {formatCurrency(paymentSummary.verifiedPaid)} ·
                                Balance:{" "}
                                <strong>{formatCurrency(paymentSummary.remainingBalance)}</strong>
                              </p>
                            </div>
                            <a
                              href={`/my-bookings/${br.id}#balance-payment`}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[#0b2e22] text-white px-3.5 py-2 text-[12px] font-semibold hover:bg-[#1d3c30] transition-colors no-underline"
                            >
                              <Wallet className="w-3.5 h-3.5" />
                              Pay Remaining Balance —{" "}
                              {formatCurrency(paymentSummary.remainingBalance)}
                            </a>
                          </div>
                        )}

                        {/* Actionable Payment Options directly inside approval notification */}
                        {isApprovedActionable && br && (
                          <div className="pt-2 rounded-md border border-emerald-200 bg-emerald-50/70 p-3.5 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-[11.5px] font-semibold uppercase tracking-[0.06em] text-emerald-900">
                                {br.bookingType === "RENT"
                                  ? "Select Rental Payment Option"
                                  : "Select Online Payment Method"}
                              </p>
                              {br.quotation && (
                                <div className="flex flex-wrap items-center gap-2">
                                  <a
                                    href={`/quotation?bookingId=${encodeURIComponent(br.id)}`}
                                    className="inline-flex items-center gap-1 rounded-md border border-emerald-700/30 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-[#0b2e22] hover:bg-emerald-100 transition-colors no-underline"
                                  >
                                    <FileText className="w-3.5 h-3.5 text-[#136c45]" />
                                    Preview Quote
                                  </a>
                                  <DocumentDownloadButton
                                    pdfUrl={`/api/quotation/preview?bookingId=${encodeURIComponent(br.id)}&download=1`}
                                    fallbackHref={`/api/quotation/preview?bookingId=${encodeURIComponent(br.id)}&format=html`}
                                    filename={`QUO-${br.requestCode}.pdf`}
                                    label="Download Quote PDF"
                                    iconSize="w-3.5 h-3.5"
                                    className="inline-flex items-center gap-1 rounded-md bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11.5px] font-semibold text-white transition-colors no-underline"
                                  />
                                </div>
                              )}
                            </div>

                            {br.bookingType === "RENT" ? (
                              <>
                                <div className="flex flex-wrap gap-2">
                                  <a
                                    href={`/my-bookings/${br.id}?plan=FULL#payment-options`}
                                    className="inline-flex items-center gap-1.5 rounded-md bg-[#0b2e22] text-white px-3.5 py-2 text-[12px] font-semibold hover:bg-[#1d3c30] transition-colors no-underline"
                                  >
                                    <CreditCard className="w-3.5 h-3.5" />
                                    Pay Full Amount (100%)
                                    {totalPayable > 0
                                      ? ` — ${formatCurrency(totalPayable)}`
                                      : ""}
                                  </a>
                                </div>
                                <p className="text-[11.5px] text-emerald-900/80">
                                  Full Payment (100%) required as a single payment. Accepted online
                                  methods: UPI, Net Banking (NEFT/RTGS), Debit / Credit Card, or
                                  Manual Bank Transfer.
                                </p>
                              </>
                            ) : (
                              <div className="flex flex-wrap gap-2">
                                <a
                                  href={`/my-bookings/${br.id}?method=UPI#payment-options`}
                                  className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 text-white px-3 py-1.5 text-[12px] font-semibold hover:bg-emerald-700 transition-colors no-underline"
                                >
                                  <Smartphone className="w-3.5 h-3.5" />
                                  Pay via UPI
                                </a>
                                <a
                                  href={`/my-bookings/${br.id}?method=BANK_NEFT_RTGS#payment-options`}
                                  className="inline-flex items-center gap-1.5 rounded-md bg-[#0b2e22] text-white px-3 py-1.5 text-[12px] font-semibold hover:bg-[#1d3c30] transition-colors no-underline"
                                >
                                  <Building2 className="w-3.5 h-3.5" />
                                  Net Banking (NEFT/RTGS)
                                </a>
                                <a
                                  href={`/my-bookings/${br.id}?method=CARD_GATEWAY#payment-options`}
                                  className="inline-flex items-center gap-1.5 rounded-md border border-black/20 bg-white text-[#0b2e22] px-3 py-1.5 text-[12px] font-semibold hover:bg-neutral-100 transition-colors no-underline"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  Debit / Credit Card
                                </a>
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-4">
                          {bookingHref && br?.requestCode && (
                            <Link
                              href={bookingHref}
                              className="inline-block text-[12px] font-mono text-[#136c45] hover:underline"
                            >
                              Open {br.requestCode} →
                            </Link>
                          )}
                          {linkedQuotation && (
                            <Link
                              href={`/my-quotations/${linkedQuotation.id}`}
                              className="inline-block text-[12px] font-mono text-[#3d594c] hover:text-[#136c45] hover:underline"
                            >
                              View Quotation {linkedQuotation.requestCode} →
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
