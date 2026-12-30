import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAdminSession, getSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  const isFormSubmit =
    contentType.includes("application/x-www-form-urlencoded") ||
    contentType.includes("multipart/form-data");

  try {
    let returnTo = "/notifications";
    let formPortal: string | null = null;
    if (isFormSubmit) {
      const fd = await request.formData();
      const rt = String(fd.get("returnTo") || "");
      if (rt.startsWith("/") && !rt.startsWith("//")) returnTo = rt;
      const p = fd.get("portal");
      if (typeof p === "string") formPortal = p;
    } else if (contentType.includes("application/json")) {
      const body = await request.json().catch(() => null);
      if (body && typeof body.portal === "string") formPortal = body.portal;
    }
    const queryPortal = new URL(request.url).searchParams.get("portal");
    const isAdmin =
      formPortal === "admin" ||
      queryPortal === "admin" ||
      returnTo.startsWith("/admin");

    const session = isAdmin
      ? await getAdminSession().catch(() => null)
      : await getSession().catch(() => null);

    if (!session) {
      if (isFormSubmit) {
        return new NextResponse(null, {
          status: 303,
          headers: { Location: isAdmin ? "/admin/login" : "/login" },
        });
      }
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    await prisma.notification.updateMany({
      where: { userId: session.userId, isRead: false, channel: "IN_APP" },
      data: { isRead: true, readAt: new Date() },
    });

    if (isFormSubmit) {
      return new NextResponse(null, { status: 303, headers: { Location: returnTo } });
    }
    return NextResponse.json({ ok: true, unreadNotifications: 0 });
  } catch (error) {
    return handleApiError(error);
  }
}
