import { NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession, getSession, requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { handleApiError } from "@/lib/api-utils";

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30).optional().or(z.literal("")),
  companyName: z.string().trim().max(120).optional().or(z.literal("")),
});

export async function GET(request: Request) {
  try {
    const portal = new URL(request.url).searchParams.get("portal") === "admin" ? "admin" : "customer";
    const session = portal === "admin" ? await getAdminSession() : await getSession();
    if (!session) {
      return NextResponse.json({ user: null, unreadNotifications: 0 });
    }

    const [user, unreadNotifications, latestNotification] = await Promise.all([
      prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          companyName: true,
          createdAt: true,
          role: { select: { name: true } },
          addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
        },
      }),
      prisma.notification.count({
        where: { userId: session.userId, isRead: false, channel: "IN_APP" },
      }),
      prisma.notification.findFirst({
        where: { userId: session.userId, channel: "IN_APP" },
        orderBy: { createdAt: "desc" },
        select: { id: true },
      }),
    ]);

    if (!user) {
      return NextResponse.json({ user: null, unreadNotifications: 0, latestNotificationId: null });
    }

    return NextResponse.json({
      user: {
        ...user,
        role: user.role.name,
      },
      unreadNotifications,
      latestNotificationId: latestNotification?.id ?? null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireAuth();
    const body = await request.json();
    const data = profileUpdateSchema.parse(body);

    const updated = await prisma.user.update({
      where: { id: session.userId },
      data: {
        fullName: data.fullName,
        phone: data.phone || null,
        companyName: data.companyName || null,
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        companyName: true,
        role: { select: { name: true } },
      },
    });

    return NextResponse.json({ user: { ...updated, role: updated.role.name } });
  } catch (error) {
    return handleApiError(error);
  }
}
