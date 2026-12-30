import { NextResponse } from "next/server";
import type { BookingStatus, RentalLifecycleStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { shipmentUpdateSchema } from "@/lib/validation";
import { lockInventoryRow } from "@/lib/inventory";
import { createNotification } from "@/lib/notifications";
import { writeAuditLog } from "@/lib/audit";
import { SHIPMENT_STATUS_LABELS } from "@/lib/format";
import { parseFlexibleBody, safeInternalRedirect } from "@/lib/cart-server";
import { handleApiError } from "@/lib/api-utils";

const FULFILMENT_ALLOWED_STATUSES = new Set<BookingStatus>([
  "CONFIRMED",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "RENTAL_ACTIVE",
  "RETURNED",
  "COMPLETED",
]);

async function applyShipmentUpdate(
  adminUserId: string,
  id: string,
  data: ReturnType<typeof shipmentUpdateSchema.parse>
) {
  return prisma.$transaction(async (tx) => {
    const booking = await tx.bookingRequest.findUnique({
      where: { id },
      include: { items: true, rentalDetail: true, shipment: true },
    });

    if (!booking) throw new Error("Booking not found.");

    const isConfirmed =
      booking.paymentStatus === "PAYMENT_VERIFIED" ||
      Boolean(booking.confirmedAt) ||
      FULFILMENT_ALLOWED_STATUSES.has(booking.status);

    if (!isConfirmed) {
      throw new Error(
        "Shipment and fulfilment updates are only allowed after payment verification."
      );
    }

    const shipment = await tx.shipment.upsert({
      where: { bookingRequestId: booking.id },
      update: {
        status: data.status,
        shippingPartner: data.shippingPartner || null,
        trackingNumber: data.trackingNumber || null,
        dispatchDate: data.dispatchDate ? new Date(data.dispatchDate) : undefined,
        expectedDeliveryDate: data.expectedDeliveryDate
          ? new Date(data.expectedDeliveryDate)
          : undefined,
        deliveredDate:
          data.deliveredDate
            ? new Date(data.deliveredDate)
            : data.status === "DELIVERED"
            ? new Date()
            : undefined,
        remarks: data.remarks || null,
        updatedById: adminUserId,
      },
      create: {
        bookingRequestId: booking.id,
        status: data.status,
        shippingPartner: data.shippingPartner || null,
        trackingNumber: data.trackingNumber || null,
        dispatchDate: data.dispatchDate ? new Date(data.dispatchDate) : null,
        expectedDeliveryDate: data.expectedDeliveryDate
          ? new Date(data.expectedDeliveryDate)
          : null,
        deliveredDate:
          data.deliveredDate
            ? new Date(data.deliveredDate)
            : data.status === "DELIVERED"
            ? new Date()
            : null,
        remarks: data.remarks || null,
        updatedById: adminUserId,
      },
    });

    let nextBookingStatus: BookingStatus = booking.status;
    if (["ORDER_PROCESSING", "PACKING", "READY_FOR_DISPATCH"].includes(data.status)) {
      nextBookingStatus = "PROCESSING";
    } else if (["SHIPPED", "OUT_FOR_DELIVERY"].includes(data.status)) {
      nextBookingStatus = "SHIPPED";
    } else if (data.status === "DELIVERED") {
      nextBookingStatus = booking.bookingType === "BUY" ? "COMPLETED" : "DELIVERED";
    } else if (
      [
        "SCHEDULED_INSTALLATION",
        "INSTALLATION_COMPLETED",
        "RENTAL_ACTIVE",
        "DISMANTLING_SCHEDULED",
      ].includes(data.status)
    ) {
      nextBookingStatus = "RENTAL_ACTIVE";
    } else if (data.status === "RETURNED") {
      nextBookingStatus = "RETURNED";
    } else if (["INSPECTION_COMPLETED", "BOOKING_CLOSED"].includes(data.status)) {
      nextBookingStatus = "COMPLETED";
    }

    if (booking.bookingType === "RENT" && booking.rentalDetail) {
      const rentalMap: Record<string, RentalLifecycleStatus> = {
        SCHEDULED_INSTALLATION: "SCHEDULED_INSTALLATION",
        INSTALLATION_COMPLETED: "INSTALLATION_COMPLETED",
        RENTAL_ACTIVE: "RENTAL_ACTIVE",
        DISMANTLING_SCHEDULED: "DISMANTLING_SCHEDULED",
        RETURNED: "RETURNED",
        INSPECTION_COMPLETED: "INSPECTION_COMPLETED",
        BOOKING_CLOSED: "CLOSED",
      };
      const mappedRentalStatus = rentalMap[data.status];
      const prevRentalStatus = booking.rentalDetail.rentalStatus;

      if (mappedRentalStatus) {
        await tx.rentalDetail.update({
          where: { id: booking.rentalDetail.id },
          data: {
            rentalStatus: mappedRentalStatus,
            returnDate:
              mappedRentalStatus === "RETURNED" || mappedRentalStatus === "CLOSED"
                ? new Date()
                : undefined,
            inspectionNotes: data.inspectionNotes || undefined,
          },
        });

        const releasingStatuses: RentalLifecycleStatus[] = [
          "RETURNED",
          "INSPECTION_COMPLETED",
          "CLOSED",
        ];
        if (
          releasingStatuses.includes(mappedRentalStatus) &&
          !releasingStatuses.includes(prevRentalStatus)
        ) {
          for (const item of booking.items) {
            const inv = await lockInventoryRow(tx, item.productId);
            const retQty = Math.min(inv.rentedQuantity, item.quantity);
            if (retQty > 0) {
              await tx.inventory.update({
                where: { id: inv.id },
                data: {
                  rentedQuantity: { decrement: retQty },
                  availableQuantity: { increment: retQty },
                },
              });
              await tx.inventoryTransaction.create({
                data: {
                  inventoryId: inv.id,
                  bookingRequestId: booking.id,
                  type: "RENT_RETURN",
                  quantityDelta: retQty,
                  previousAvailable: inv.availableQuantity,
                  newAvailable: inv.availableQuantity + retQty,
                  notes: `Rental unit returned (${booking.requestCode})`,
                  performedById: adminUserId,
                },
              });
            }
          }
        }
      }
    }

    if (nextBookingStatus !== booking.status) {
      await tx.bookingRequest.update({
        where: { id: booking.id },
        data: { status: nextBookingStatus },
      });
    }

    await tx.bookingStatusHistory.create({
      data: {
        bookingRequestId: booking.id,
        fromStatus: booking.status,
        toStatus: nextBookingStatus,
        changedById: adminUserId,
        note: `Fulfilment updated to ${SHIPMENT_STATUS_LABELS[data.status]}${
          data.trackingNumber ? ` (Tracking: ${data.trackingNumber})` : ""
        }`,
      },
    });

    await createNotification(
      {
        userId: booking.userId,
        bookingRequestId: booking.id,
        audience: "CUSTOMER",
        type:
          data.status === "SHIPPED"
            ? "PRODUCT_DISPATCHED"
            : data.status === "DELIVERED"
            ? "PRODUCT_DELIVERED"
            : "ORDER_PROCESSING",
        title: `Fulfilment Update: ${SHIPMENT_STATUS_LABELS[data.status]}`,
        message: `Order ${booking.requestCode} status is now "${
          SHIPMENT_STATUS_LABELS[data.status]
        }"${data.trackingNumber ? `. Tracking: ${data.trackingNumber}` : ""}.`,
      },
      tx
    );

    await writeAuditLog(
      {
        actorId: adminUserId,
        action: "SHIPMENT_UPDATED",
        entityType: "SHIPMENT",
        entityId: shipment.id,
        metadata: {
          bookingId: booking.id,
          status: data.status,
          trackingNumber: data.trackingNumber,
        },
      },
      tx
    );

    return { shipment, bookingStatus: nextBookingStatus };
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await context.params;
    const body = await request.json();
    const data = shipmentUpdateSchema.parse(body);

    const updated = await applyShipmentUpdate(admin.userId, id, data);
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  let isForm = false;
  let returnTo = "/admin/bookings";
  try {
    const admin = await requireAdmin();
    const { id } = await context.params;
    returnTo = `/admin/bookings/${id}#fulfilment`;

    const parsed = await parseFlexibleBody(request);
    isForm = parsed.isForm;
    if (parsed.data.returnTo) {
      returnTo = safeInternalRedirect(parsed.data.returnTo, returnTo);
    }

    const data = shipmentUpdateSchema.parse({
      status: parsed.data.status,
      shippingPartner: parsed.data.shippingPartner || "",
      trackingNumber: parsed.data.trackingNumber || "",
      dispatchDate: parsed.data.dispatchDate || "",
      expectedDeliveryDate: parsed.data.expectedDeliveryDate || "",
      deliveredDate: parsed.data.deliveredDate || "",
      remarks: parsed.data.remarks || "",
      inspectionNotes: parsed.data.inspectionNotes || "",
    });

    const updated = await applyShipmentUpdate(admin.userId, id, data);

    if (isForm) {
      const target = new URL(returnTo, "http://internal.local");
      target.searchParams.set("fulfilmentUpdated", "1");
      target.searchParams.delete("fulfilmentError");
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${target.pathname}${target.search}${target.hash || "#fulfilment"}` },
      });
    }

    return NextResponse.json(updated);
  } catch (error) {
    if (isForm) {
      const msg =
        error instanceof Error ? error.message : "Fulfilment update failed.";
      const target = new URL(returnTo, "http://internal.local");
      target.searchParams.set("fulfilmentError", msg);
      target.searchParams.delete("fulfilmentUpdated");
      return new NextResponse(null, {
        status: 303,
        headers: { Location: `${target.pathname}${target.search}${target.hash || "#fulfilment"}` },
      });
    }
    return handleApiError(error);
  }
}
