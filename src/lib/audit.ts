import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isQuotaExceededError } from "@/lib/firestore-prisma";
import type { DbTx } from "@/lib/inventory";

export async function writeAuditLog(
  params: {
    actorId?: string | null;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, unknown>;
    ipAddress?: string | null;
  },
  tx?: DbTx
) {
  const client = tx ?? prisma;
  try {
    await client.auditLog.create({
      data: {
        actorId: params.actorId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        metadata: (params.metadata as Prisma.InputJsonValue | undefined) ?? Prisma.JsonNull,
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    if (isQuotaExceededError(err)) {
      console.warn(`[AuditLog] Skipped ${params.action} due to Firestore quota exhaustion.`);
      return;
    }
    throw err;
  }
}
