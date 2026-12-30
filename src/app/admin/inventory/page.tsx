import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import {
  AdminInventoryClient,
  type InventoryRowItem,
  type InventoryTxItem,
} from "@/components/AdminInventoryClient";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/inventory");
  }

  const sp = await searchParams;
  const updated = sp.updated === "1";
  const invError = typeof sp.invError === "string" ? sp.invError.trim() : "";

  const [invRows, txRows] = await Promise.all([
    prisma.inventory.findMany({
      include: {
        product: {
          select: {
            sku: true,
            name: true,
            prepBufferDays: true,
            category: { select: { name: true } },
          },
        },
      },
      orderBy: { product: { sku: "asc" } },
    }),
    prisma.inventoryTransaction.findMany({
      take: 40,
      orderBy: { createdAt: "desc" },
      include: {
        inventory: {
          select: {
            product: { select: { sku: true, name: true } },
          },
        },
        bookingRequest: { select: { requestCode: true } },
      },
    }),
  ]);

  const initialInventory: InventoryRowItem[] = invRows.map((i) => ({
    id: i.id,
    productId: i.productId,
    totalQuantity: i.totalQuantity,
    availableQuantity: i.availableQuantity,
    reservedQuantity: i.reservedQuantity,
    rentedQuantity: i.rentedQuantity,
    soldQuantity: i.soldQuantity,
    damagedQuantity: i.damagedQuantity,
    reorderThreshold: i.reorderThreshold,
    product: i.product,
  }));

  const initialTransactions: InventoryTxItem[] = txRows.map((t) => ({
    id: t.id,
    type: t.type,
    quantityDelta: t.quantityDelta,
    previousAvailable: t.previousAvailable,
    newAvailable: t.newAvailable,
    notes: t.notes,
    createdAt: t.createdAt.toISOString(),
    inventory: t.inventory,
    bookingRequest: t.bookingRequest,
  }));

  return (
    <AdminShell
      title="Inventory Management"
      subtitle="Track total, available, reserved, rented, sold, and damaged units with atomic stock adjustments"
    >
      <AdminInventoryClient
        initialInventory={initialInventory}
        initialTransactions={initialTransactions}
        initialSuccess={updated}
        initialError={invError}
      />
    </AdminShell>
  );
}
