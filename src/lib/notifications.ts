import type { NotificationAudience } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ADMIN_ROLES } from "@/lib/auth";
import type { DbTx } from "@/lib/inventory";

interface CreateNotificationInput {
  userId: string;
  bookingRequestId?: string | null;
  quotationRequestId?: string | null;
  quotationRequestCode?: string | null;
  audience: NotificationAudience;
  type: string;
  title: string;
  message: string;
}

function isEmailProviderConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function isWhatsAppProviderConfigured(): boolean {
  return Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export async function createNotification(
  input: CreateNotificationInput,
  tx?: DbTx
) {
  const client = tx ?? prisma;

  const extraQuotationFields: Record<string, string | null> = {};
  if (input.quotationRequestId !== undefined) {
    extraQuotationFields.quotationRequestId = input.quotationRequestId ?? null;
  }
  if (input.quotationRequestCode !== undefined) {
    extraQuotationFields.quotationRequestCode = input.quotationRequestCode ?? null;
  }

  // Always deliver in-app notification directly to the database
  const created = await client.notification.create({
    data: {
      userId: input.userId,
      bookingRequestId: input.bookingRequestId ?? null,
      audience: input.audience,
      type: input.type,
      title: input.title,
      message: input.message,
      channel: "IN_APP",
      deliveryStatus: "DELIVERED",
      ...extraQuotationFields,
    } as Parameters<typeof client.notification.create>[0]["data"],
  });

  // External channels are never falsely marked DELIVERED when unconfigured.
  // Architecture hook ready for SMTP / WhatsApp Business API integration.
  if (process.env.ENABLE_EXTERNAL_NOTIFICATION_LOGS === "true") {
    await client.notification.createMany({
      data: [
        {
          userId: input.userId,
          bookingRequestId: input.bookingRequestId ?? null,
          audience: input.audience,
          type: `${input.type}_EMAIL`,
          title: input.title,
          message: input.message,
          channel: "EMAIL",
          deliveryStatus: isEmailProviderConfigured() ? "QUEUED" : "PROVIDER_NOT_CONFIGURED",
        },
        {
          userId: input.userId,
          bookingRequestId: input.bookingRequestId ?? null,
          audience: input.audience,
          type: `${input.type}_WHATSAPP`,
          title: input.title,
          message: input.message,
          channel: "WHATSAPP",
          deliveryStatus: isWhatsAppProviderConfigured() ? "QUEUED" : "PROVIDER_NOT_CONFIGURED",
        },
      ],
    });
  }

  return created;
}

export async function notifyAllAdmins(
  input: Omit<CreateNotificationInput, "userId" | "audience">,
  tx?: DbTx
) {
  const client = tx ?? prisma;
  const admins = await client.user.findMany({
    where: {
      isActive: true,
      role: { name: { in: ADMIN_ROLES } },
    },
    select: { id: true },
  });

  for (const admin of admins) {
    await createNotification(
      {
        ...input,
        userId: admin.id,
        audience: "ADMIN",
      },
      tx
    );
  }
}

export function getNotificationProviderStatus() {
  return {
    inApp: { configured: true, status: "ACTIVE" },
    email: {
      configured: isEmailProviderConfigured(),
      status: isEmailProviderConfigured() ? "CONFIGURED" : "PROVIDER_NOT_CONFIGURED",
    },
    whatsapp: {
      configured: isWhatsAppProviderConfigured(),
      status: isWhatsAppProviderConfigured() ? "CONFIGURED" : "PROVIDER_NOT_CONFIGURED",
    },
  };
}
