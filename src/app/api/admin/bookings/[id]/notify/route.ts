import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { createNotification } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-utils";

const notifySchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(160),
  message: z.string().trim().min(2, "Response message is required").max(2000),
});

function relativeRedirect(path: string): NextResponse {
  const safePath = path.startsWith("/") && !path.startsWith("//") ? path : "/admin/bookings";
  return new NextResponse(null, { status: 303, headers: { Location: safePath } });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const contentType = request.headers.get("content-type") || "";
  const isFormSubmit =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");

  const { id } = await context.params;

  try {
    const admin = await requireAdmin();

    let rawTitle = "";
    let rawMessage = "";
    if (isFormSubmit) {
      const fd = await request.formData();
      rawTitle = String(fd.get("title") || "");
      rawMessage = String(fd.get("message") || "");
    } else {
      const body = await request.json();
      rawTitle = String(body?.title || "");
      rawMessage = String(body?.message || "");
    }

    const parsed = notifySchema.safeParse({
      title: rawTitle || "Administrator Response",
      message: rawMessage,
    });
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Please enter a response message.";
      if (isFormSubmit) {
        return relativeRedirect(`/admin/bookings/${id}?notifyError=${encodeURIComponent(msg)}`);
      }
      return NextResponse.json({ error: msg }, { status: 400 });
    }

    const booking = await prisma.bookingRequest.findUnique({
      where: { id },
      select: { id: true, userId: true, requestCode: true, status: true },
    });
    if (!booking) {
      if (isFormSubmit) return relativeRedirect("/admin/bookings");
      return NextResponse.json({ error: "Booking request not found." }, { status: 404 });
    }

    const notif = await prisma.$transaction(async (tx) => {
      const created = await createNotification(
        {
          userId: booking.userId,
          bookingRequestId: booking.id,
          audience: "CUSTOMER",
          type: "BOOKING_STATUS_UPDATED",
          title: parsed.data.title,
          message: `[${booking.requestCode}] ${parsed.data.message}`,
        },
        tx
      );

      await tx.bookingStatusHistory.create({
        data: {
          bookingRequestId: booking.id,
          fromStatus: booking.status,
          toStatus: booking.status,
          changedById: admin.userId,
          note: `Admin response sent: ${parsed.data.message}`,
        },
      });

      await writeAuditLog(
        {
          actorId: admin.userId,
          action: "ADMIN_NOTIFICATION_SENT",
          entityType: "BOOKING_REQUEST",
          entityId: booking.id,
          metadata: { title: parsed.data.title, message: parsed.data.message },
        },
        tx
      );

      return created;
    });

    if (isFormSubmit) {
      return relativeRedirect(`/admin/bookings/${id}?notified=1`);
    }

    return NextResponse.json({ notification: notif }, { status: 201 });
  } catch (error) {
    if (isFormSubmit) {
      return relativeRedirect(
        `/admin/bookings/${id}?notifyError=${encodeURIComponent("Failed to send notification.")}`
      );
    }
    return handleApiError(error);
  }
}
