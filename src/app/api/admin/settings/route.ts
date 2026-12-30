import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireApprover } from "@/lib/auth";
import { getAllSettings } from "@/lib/settings";
import { getNotificationProviderStatus } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  try {
    await requireAdmin();
    const settings = await getAllSettings();
    const notificationProviders = getNotificationProviderStatus();
    const auditLogs = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { actor: { select: { fullName: true, email: true } } },
    });

    return NextResponse.json({
      settings,
      providers: {
        notifications: notificationProviders,
        storage: {
          driver: process.env.UPLOAD_DRIVER || "local",
          cloudinaryConfigured: Boolean(
            process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY
          ),
        },
        paymentGateway: {
          configured: Boolean(
            process.env.PAYMENT_GATEWAY_KEY && process.env.PAYMENT_GATEWAY_SECRET
          ),
        },
      },
      auditLogs,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await requireApprover();
    const body = await request.json();

    for (const key of ["company", "payment", "rental"] as const) {
      if (body[key] && typeof body[key] === "object") {
        await prisma.siteSetting.upsert({
          where: { key },
          update: { value: body[key] as Prisma.InputJsonValue },
          create: { key, value: body[key] as Prisma.InputJsonValue },
        });
      }
    }

    await writeAuditLog({
      actorId: admin.userId,
      action: "SETTINGS_UPDATED",
      entityType: "SITE_SETTING",
      entityId: "global",
      metadata: { updatedKeys: Object.keys(body) },
    });

    const settings = await getAllSettings();
    return NextResponse.json({ settings });
  } catch (error) {
    return handleApiError(error);
  }
}
