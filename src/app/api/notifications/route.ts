import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  isQuotationNotificationType,
  listQuotationRequests,
  resolveQuotationForNotification,
  type QuotationRequestRecord,
} from "@/lib/quotation-requests-store";

export async function GET() {
  try {
    const session = await requireAuth();
    const [notifications, quotations] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: session.userId, channel: "IN_APP" },
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          bookingRequest: {
            select: { id: true, requestCode: true, status: true },
          },
        },
      }),
      listQuotationRequests({ userId: session.userId }),
    ]);

    const qById = new Map<string, QuotationRequestRecord>();
    const qByCode = new Map<string, QuotationRequestRecord>();
    for (const q of quotations) {
      qById.set(q.id, q);
      qByCode.set(q.requestCode.toUpperCase(), q);
    }

    const enriched = notifications.map((n) => {
      const rec = n as typeof n & {
        quotationRequestId?: string | null;
        quotationRequestCode?: string | null;
      };
      const matched = resolveQuotationForNotification(rec, qById, qByCode);
      const isQuotation = Boolean(matched) && (isQuotationNotificationType(n.type) || !n.bookingRequest);
      const isQuotationReviewed = Boolean(matched && matched.status !== "PENDING_ADMIN_REVIEW");
      const targetUrl = isQuotation && matched
        ? isQuotationReviewed
          ? `/my-quotations/${matched.id}`
          : null
        : n.bookingRequestId
        ? `/my-bookings/${n.bookingRequestId}`
        : matched && isQuotationReviewed
        ? `/my-quotations/${matched.id}`
        : null;

      return {
        ...n,
        quotationRequestId: matched?.id ?? rec.quotationRequestId ?? null,
        quotationRequestCode: matched?.requestCode ?? rec.quotationRequestCode ?? null,
        targetUrl,
      };
    });

    const unreadCount = notifications.filter((n) => !n.isRead).length;
    return NextResponse.json({ notifications: enriched, unreadCount });
  } catch (error) {
    return handleApiError(error);
  }
}
