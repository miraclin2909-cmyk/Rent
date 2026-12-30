import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const portal = new URL(request.url).searchParams.get("portal");
    const session =
      portal === "admin"
        ? await getAdminSession().catch(() => null)
        : (await getSession().catch(() => null)) ??
          (await getAdminSession().catch(() => null));

    if (!session) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const { id } = await context.params;
    const notif = await prisma.notification.findUnique({ where: { id } });
    if (!notif || notif.userId !== session.userId) {
      return NextResponse.json({ error: "Notification not found." }, { status: 404 });
    }
    const updated = await prisma.notification.update({
      where: { id },
      data: { isRead: true, readAt: new Date() },
    });
    const unreadNotifications = await prisma.notification.count({
      where: { userId: session.userId, isRead: false, channel: "IN_APP" },
    });
    return NextResponse.json({ notification: updated, unreadNotifications });
  } catch (error) {
    return handleApiError(error);
  }
}
