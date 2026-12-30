import type { Prisma, BookingStatus } from "@prisma/client";
import { addDays, subDays } from "date-fns";

export type DbTx = Prisma.TransactionClient;

const ACTIVE_RENTAL_RESERVING_STATUSES: BookingStatus[] = [
  "APPROVED_PAYMENT_PENDING",
  "PAYMENT_SUBMITTED",
  "PAYMENT_UNDER_VERIFICATION",
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "RENTAL_ACTIVE",
];

/**
 * Acquires a PostgreSQL row-level exclusive lock on the product's inventory row.
 * Prevents race conditions and double allocation during concurrent approvals/confirmations.
 */
export async function lockInventoryRow(tx: DbTx, productId: string) {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      productId: string;
      totalQuantity: number;
      availableQuantity: number;
      reservedQuantity: number;
      rentedQuantity: number;
      soldQuantity: number;
      damagedQuantity: number;
    }>
  >`
    SELECT id, "productId", "totalQuantity", "availableQuantity", "reservedQuantity",
           "rentedQuantity", "soldQuantity", "damagedQuantity"
    FROM inventory
    WHERE "productId" = ${productId}
    FOR UPDATE
  `;

  if (!rows.length) {
    throw new Error("Inventory record not found for product.");
  }
  return rows[0];
}

export interface RentalAvailabilityResult {
  sellableFleetCapacity: number;
  overlappingCommittedQty: number;
  availableForWindow: number;
  bufferDays: number;
  conflicts: Array<{
    bookingId: string;
    requestCode: string;
    status: BookingStatus;
    quantity: number;
    startDate: Date;
    endDate: Date;
  }>;
}

/**
 * Calculates how many units are genuinely available for a rental date window,
 * accounting for sold/damaged units, overlapping active/approved rental bookings,
 * and preparation/return buffer days.
 */
export async function calculateRentalAvailability(
  tx: DbTx,
  productId: string,
  startDate: Date,
  endDate: Date,
  excludeBookingId?: string
): Promise<RentalAvailabilityResult> {
  const product = await tx.product.findUnique({
    where: { id: productId },
    select: {
      prepBufferDays: true,
      inventory: true,
    },
  });

  if (!product || !product.inventory) {
    return {
      sellableFleetCapacity: 0,
      overlappingCommittedQty: 0,
      availableForWindow: 0,
      bufferDays: 0,
      conflicts: [],
    };
  }

  const inv = product.inventory;
  const bufferDays = product.prepBufferDays ?? 1;
  // Total physical units eligible for rental (excludes permanently sold and damaged units)
  const fleetCapacity = Math.max(0, inv.totalQuantity - inv.soldQuantity - inv.damagedQuantity);

  // Also subtract any BUY bookings currently reserved (awaiting payment / confirmed before ship)
  const pendingBuyItems = await tx.bookingItem.aggregate({
    _sum: { quantity: true },
    where: {
      productId,
      bookingRequestId: excludeBookingId ? { not: excludeBookingId } : undefined,
      bookingRequest: {
        bookingType: "BUY",
        status: {
          in: [
            "APPROVED_PAYMENT_PENDING",
            "PAYMENT_SUBMITTED",
            "PAYMENT_UNDER_VERIFICATION",
            "CONFIRMED",
            "PROCESSING",
          ],
        },
      },
    },
  });
  const buyReservedQty = pendingBuyItems._sum.quantity ?? 0;

  // Find all overlapping rental booking items within buffer window
  const expandedStart = subDays(startDate, bufferDays);
  const expandedEnd = addDays(endDate, bufferDays);

  const overlappingItems = await tx.bookingItem.findMany({
    where: {
      productId,
      bookingRequestId: excludeBookingId ? { not: excludeBookingId } : undefined,
      bookingRequest: {
        bookingType: "RENT",
        status: { in: ACTIVE_RENTAL_RESERVING_STATUSES },
        rentalDetail: {
          is: {
            startDate: { lte: expandedEnd },
            endDate: { gte: expandedStart },
            rentalStatus: { notIn: ["RETURNED", "INSPECTION_COMPLETED", "CLOSED"] },
          },
        },
      },
    },
    select: {
      quantity: true,
      bookingRequest: {
        select: {
          id: true,
          requestCode: true,
          status: true,
          rentalDetail: {
            select: { startDate: true, endDate: true, bufferDays: true },
          },
        },
      },
    },
  });

  // Evaluate exact per-day peak overlap so non-overlapping sequential bookings don't double-count
  const effectiveConflicts = overlappingItems.filter((item) => {
    const rd = item.bookingRequest.rentalDetail;
    if (!rd) return false;
    const otherStart = subDays(rd.startDate, rd.bufferDays ?? bufferDays);
    const otherEnd = addDays(rd.endDate, rd.bufferDays ?? bufferDays);
    return startDate <= otherEnd && endDate >= otherStart;
  });

  let peakOverlap = 0;
  const checkStart = startDate.getTime();
  const checkEnd = endDate.getTime();
  const dayMs = 86_400_000;

  // Cap check loop safely (for multi-year windows sample critical boundary dates)
  if (effectiveConflicts.length > 0) {
    const candidatePoints = new Set<number>([checkStart, checkEnd]);
    for (const c of effectiveConflicts) {
      const rd = c.bookingRequest.rentalDetail!;
      const bStart = subDays(rd.startDate, rd.bufferDays ?? bufferDays).getTime();
      const bEnd = addDays(rd.endDate, rd.bufferDays ?? bufferDays).getTime();
      if (bStart >= checkStart && bStart <= checkEnd) candidatePoints.add(bStart);
      if (bEnd >= checkStart && bEnd <= checkEnd) candidatePoints.add(bEnd);
      if (bStart + dayMs >= checkStart && bStart + dayMs <= checkEnd) {
        candidatePoints.add(bStart + dayMs);
      }
    }

    for (const ts of candidatePoints) {
      let dayQty = 0;
      for (const c of effectiveConflicts) {
        const rd = c.bookingRequest.rentalDetail!;
        const bStart = subDays(rd.startDate, rd.bufferDays ?? bufferDays).getTime();
        const bEnd = addDays(rd.endDate, rd.bufferDays ?? bufferDays).getTime();
        if (ts >= bStart && ts <= bEnd) {
          dayQty += c.quantity;
        }
      }
      if (dayQty > peakOverlap) peakOverlap = dayQty;
    }
  }

  const sellableFleetCapacity = Math.max(0, fleetCapacity - buyReservedQty);
  const availableForWindow = Math.max(0, sellableFleetCapacity - peakOverlap);

  return {
    sellableFleetCapacity,
    overlappingCommittedQty: peakOverlap,
    availableForWindow,
    bufferDays,
    conflicts: effectiveConflicts.map((c) => ({
      bookingId: c.bookingRequest.id,
      requestCode: c.bookingRequest.requestCode,
      status: c.bookingRequest.status,
      quantity: c.quantity,
      startDate: c.bookingRequest.rentalDetail!.startDate,
      endDate: c.bookingRequest.rentalDetail!.endDate,
    })),
  };
}
