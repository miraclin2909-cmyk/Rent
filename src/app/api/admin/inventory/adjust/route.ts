import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { inventoryAdjustSchema } from "@/lib/validation";
import { lockInventoryRow } from "@/lib/inventory";
import { writeAuditLog } from "@/lib/audit";
import { parseFlexibleBody, safeInternalRedirect } from "@/lib/cart-server";
import { handleApiError } from "@/lib/api-utils";

export async function POST(request: Request) {
  let isForm = false;
  let returnTo = "/admin/inventory";
  try {
    const admin = await requireAdmin();
    const parsed = await parseFlexibleBody(request);
    isForm = parsed.isForm;
    returnTo = safeInternalRedirect(parsed.data.returnTo, "/admin/inventory");

    const data = inventoryAdjustSchema.parse({
      productId: parsed.data.productId,
      type: parsed.data.type,
      quantityDelta: Number(parsed.data.quantityDelta),
      notes: parsed.data.notes,
    });

    const updated = await prisma.$transaction(async (tx) => {
      const inv = await lockInventoryRow(tx, data.productId);

      let newTotal = inv.totalQuantity;
      let newAvailable = inv.availableQuantity;
      let newDamaged = inv.damagedQuantity;

      if (data.type === "RESTOCK") {
        if (data.quantityDelta <= 0) throw new Error("Restock quantity must be positive.");
        newTotal += data.quantityDelta;
        newAvailable += data.quantityDelta;
      } else if (data.type === "DAMAGE") {
        const dmg = Math.abs(data.quantityDelta);
        if (dmg <= 0) throw new Error("Damaged quantity must be greater than zero.");
        if (inv.availableQuantity < dmg) {
          throw new Error(
            `Cannot mark ${dmg} units damaged; only ${inv.availableQuantity} available.`
          );
        }
        newAvailable -= dmg;
        newDamaged += dmg;
      } else {
        // Direct total/available adjustment
        newTotal += data.quantityDelta;
        newAvailable += data.quantityDelta;
        if (newTotal < 0 || newAvailable < 0) {
          throw new Error("Adjustment would result in negative inventory stock.");
        }
      }

      const saved = await tx.inventory.update({
        where: { id: inv.id },
        data: {
          totalQuantity: newTotal,
          availableQuantity: newAvailable,
          damagedQuantity: newDamaged,
        },
      });

      const effectiveDelta = newAvailable - inv.availableQuantity;

      await tx.inventoryTransaction.create({
        data: {
          inventoryId: inv.id,
          type: data.type,
          quantityDelta: effectiveDelta,
          previousAvailable: inv.availableQuantity,
          newAvailable,
          notes: data.notes,
          performedById: admin.userId,
        },
      });

      await writeAuditLog(
        {
          actorId: admin.userId,
          action: "INVENTORY_ADJUSTED",
          entityType: "INVENTORY",
          entityId: inv.id,
          metadata: {
            ...data,
            quantityDelta: effectiveDelta,
            previousAvailable: inv.availableQuantity,
            newAvailable,
          },
        },
        tx
      );

      return saved;
    });

    if (isForm) {
      const target = new URL(returnTo, "http://internal.local");
      target.searchParams.set("updated", "1");
      target.searchParams.delete("invError");
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${target.pathname}${target.search}` },
      });
    }

    return NextResponse.json({ inventory: updated });
  } catch (error) {
    if (isForm) {
      const msg = error instanceof Error ? error.message : "Stock adjustment failed.";
      const target = new URL(returnTo, "http://internal.local");
      target.searchParams.set("invError", msg);
      target.searchParams.delete("updated");
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${target.pathname}${target.search}` },
      });
    }
    return handleApiError(error);
  }
}
