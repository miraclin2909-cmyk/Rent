import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Bell, CheckCheck, FileText } from "lucide-react";
import { prisma } from "@/lib/prisma";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import { MarkNotificationsReadOnOpen } from "@/components/MarkNotificationsReadOnOpen";
import { formatDateTime } from "@/lib/format";
import {
  isQuotationNotificationType,
  listQuotationRequests,
  resolveQuotationForNotification,
  type QuotationRequestRecord,
} from "@/lib/quotation-requests-store";

export const dynamic = "force-dynamic";

type AdminNotificationWithExtras = Awaited<
  ReturnType<typeof prisma.notification.findMany<{
    include: {
      bookingRequest: { select: { id: true; requestCode: true } };
    };
  }>>
>[number] & {
  quotationRequestId?: string | null;
  quotationRequestCode?: string | null;
};

function quotationPill(q: QuotationRequestRecord): { label: string; cls: string } {
  if (q.bookingRequestId || q.customerDecision === "ACCEPTED") {
    return {
      label: `Customer Accepted · ${q.bookingRequestCode || "Booking"}`,
      cls: "bg-emerald-100 text-emerald-900 border-emerald-300",
    };
  }
  if (q.customerDecision === "DECLINED") {
    return {
      label: "Customer Declined",
      cls: "bg-neutral-100 text-neutral-800 border-neutral-300",
    };
  }
  if (q.status === "APPROVED_QUOTED") {
    return {
      label: "Approved / Quoted",
      cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  if (q.status === "REJECTED") {
    return {
      label: "Rejected",
      cls: "bg-red-50 text-red-800 border-red-200",
    };
  }
  return {
    label: "Pending Review",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  };
}

export default async function AdminNotificationsPage() {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/notifications");
  }

  const [items, quotations] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: session.userId, channel: "IN_APP" },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        bookingRequest: { select: { id: true, requestCode: true } },
      },
    }) as Promise<AdminNotificationWithExtras[]>,
    listQuotationRequests(),
  ]);

  const qById = new Map<string, QuotationRequestRecord>();
  const qByCode = new Map<string, QuotationRequestRecord>();
  for (const q of quotations) {
    qById.set(q.id, q);
    qByCode.set(q.requestCode.toUpperCase(), q);
  }

  const hasUnread = items.some((n) => !n.isRead);

  return (
    <AdminShell
      title="Admin Notifications"
      subtitle="Quotation requests, customer decisions, new bookings, payments, and return alerts"
      actions={
        hasUnread ? (
          <form method="POST" action="/api/notifications/read-all">
            <input type="hidden" name="portal" value="admin" />
            <input type="hidden" name="returnTo" value="/admin/notifications" />
            <button type="submit" className="btn-secondary !py-2">
              <CheckCheck className="w-4 h-4" />
              Mark all read
            </button>
          </form>
        ) : undefined
      }
    >
      <MarkNotificationsReadOnOpen portal="admin" hasUnread={hasUnread} />
      <div className="corner-card rounded-md bg-white overflow-hidden">
        {items.length === 0 ? (
          <div className="p-14 text-center">
            <Bell className="w-9 h-9 text-[#728194] mx-auto mb-3" />
            <p className="text-[15px] font-semibold">No notifications</p>
          </div>
        ) : (
          <ul className="divide-y divide-black/[0.08]">
            {items.map((n) => {
              const linkedQuotation = resolveQuotationForNotification(n, qById, qByCode);
              const isQuotationNotif =
                Boolean(linkedQuotation) &&
                (isQuotationNotificationType(n.type) || !n.bookingRequestId);
              const bookingId =
                n.bookingRequestId || linkedQuotation?.bookingRequestId || null;
              const bookingCode =
                n.bookingRequest?.requestCode || linkedQuotation?.bookingRequestCode || null;

              const primaryHref =
                isQuotationNotif && linkedQuotation
                  ? `/admin/quotations/${linkedQuotation.id}`
                  : bookingId
                  ? `/admin/bookings/${bookingId}`
                  : null;

              const pill = linkedQuotation ? quotationPill(linkedQuotation) : null;

              return (
                <li
                  key={n.id}
                  className={`transition-colors hover:bg-[#f6f0e4] ${
                    !n.isRead ? "bg-[#dfc18b]/[0.12]" : "bg-white"
                  }`}
                >
                  <div className="p-5 flex items-start gap-3.5">
                    <span
                      className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                        !n.isRead ? "bg-[#dfc18b] border border-[#0b192c]" : "bg-black/15"
                      }`}
                    />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      {primaryHref ? (
                        <Link
                          href={primaryHref}
                          className="block no-underline text-inherit space-y-1 group"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              {isQuotationNotif && (
                                <FileText className="w-4 h-4 text-[#8a6526] shrink-0" />
                              )}
                              <p className="text-[14px] font-semibold text-[#0b192c] group-hover:underline">
                                {n.title}
                              </p>
                              {pill && (
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold border whitespace-nowrap ${pill.cls}`}
                                >
                                  {pill.label}
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] text-[#5c6e82] whitespace-nowrap">
                              {formatDateTime(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-[13px] text-[#3e5268]">{n.message}</p>
                        </Link>
                      ) : (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[14px] font-semibold text-[#0b192c]">{n.title}</p>
                            <span className="text-[11px] text-[#5c6e82] whitespace-nowrap">
                              {formatDateTime(n.createdAt)}
                            </span>
                          </div>
                          <p className="text-[13px] text-[#3e5268]">{n.message}</p>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-4 pt-0.5">
                        {linkedQuotation && (
                          <Link
                            href={`/admin/quotations/${linkedQuotation.id}`}
                            className="inline-flex items-center gap-1 text-[12px] font-mono font-semibold text-[#8a6526] hover:underline no-underline"
                          >
                            {linkedQuotation.status === "PENDING_ADMIN_REVIEW"
                              ? `Review Quotation ${linkedQuotation.requestCode}`
                              : `View Processed Quotation ${linkedQuotation.requestCode}`}
                            <ArrowRight className="w-3.5 h-3.5" />
                          </Link>
                        )}
                        {bookingId && bookingCode && (
                          <Link
                            href={`/admin/bookings/${bookingId}`}
                            className="inline-flex items-center gap-1 text-[12px] font-mono text-[#0b192c] hover:text-[#8a6526] hover:underline no-underline"
                          >
                            Open Booking {bookingCode}
                            <ArrowRight className="w-3.5 h-3.5" />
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
    </AdminShell>
  );
}
