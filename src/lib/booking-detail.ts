import type {
  BookingStatus,
  PaymentStatus,
  RentalLifecycleStatus,
  ShipmentStatus,
} from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { calculateRentalAvailability } from "@/lib/inventory";
import { filterVisiblePayments } from "@/lib/payment-options";

export interface SerializedBookingDetail {
  id: string;
  userId: string;
  requestCode: string;
  bookingType: "BUY" | "RENT";
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryAddress: string;
  city: string;
  state: string;
  postalCode: string;
  eventLocation: string | null;
  notes: string | null;
  rejectionReason: string | null;
  createdAt: string;
  items: Array<{
    id: string;
    quantity: number;
    unitPrice: number | null;
    securityDeposit: number | null;
    lineTotal: number | null;
    product: {
      id: string;
      sku: string;
      name: string;
      slug: string;
      isActive: boolean;
      category: { name: string };
      images: Array<{ url: string; altText: string }>;
      inventory: {
        totalQuantity: number;
        availableQuantity: number;
        reservedQuantity: number;
        rentedQuantity: number;
      } | null;
    };
  }>;
  rentalDetail: {
    startDate: string;
    endDate: string;
    durationDays: number;
    bufferDays: number;
    rentalStatus: RentalLifecycleStatus;
    returnDate: string | null;
  } | null;
  quotation: {
    subtotal: number;
    taxAmount: number;
    deliveryCharge: number;
    securityDeposit: number;
    discountAmount: number;
    totalPayable: number;
    paymentInstructions: string;
    paymentDeadline: string;
    notes: string | null;
  } | null;
  payments: Array<{
    id: string;
    amount: number;
    method: string;
    status: PaymentStatus;
    transactionReference: string | null;
    remarks: string | null;
    createdAt: string;
    proofs: Array<{ id: string; fileUrl: string; fileName: string }>;
  }>;
  shipment: {
    status: ShipmentStatus;
    shippingPartner: string | null;
    trackingNumber: string | null;
    dispatchDate: string | null;
    expectedDeliveryDate: string | null;
    deliveredDate: string | null;
    remarks: string | null;
  } | null;
  statusHistory: Array<{
    id: string;
    toStatus: BookingStatus;
    note: string | null;
    createdAt: string;
  }>;
}

export interface SerializedAvailabilityCheck {
  productId: string;
  requestedQuantity: number;
  sufficient: boolean;
  mode: "BUY" | "RENT";
  availableForWindow: number;
  bufferDays: number;
  conflicts: Array<{
    bookingId: string;
    requestCode: string;
    status: string;
    quantity: number;
    startDate: string;
    endDate: string;
  }>;
}

export async function loadBookingDetailById(
  idOrCode: string
): Promise<SerializedBookingDetail | null> {
  const booking = await prisma.bookingRequest.findFirst({
    where: { OR: [{ id: idOrCode }, { requestCode: idOrCode }] },
    include: {
      items: {
        include: {
          product: {
            select: {
              id: true,
              sku: true,
              name: true,
              slug: true,
              isActive: true,
              category: { select: { name: true } },
              images: {
                orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
                take: 2,
                select: { url: true, altText: true },
              },
              inventory: {
                select: {
                  totalQuantity: true,
                  availableQuantity: true,
                  reservedQuantity: true,
                  rentedQuantity: true,
                },
              },
            },
          },
        },
      },
      rentalDetail: true,
      quotation: true,
      payments: {
        orderBy: { createdAt: "desc" },
        include: {
          proofs: { select: { id: true, fileUrl: true, fileName: true } },
        },
      },
      shipment: true,
      statusHistory: { orderBy: { createdAt: "asc" } },
    },
  });

  if (!booking) return null;

  return {
    id: booking.id,
    userId: booking.userId,
    requestCode: booking.requestCode,
    bookingType: booking.bookingType,
    status: booking.status,
    paymentStatus: booking.paymentStatus,
    customerName: booking.customerName,
    customerEmail: booking.customerEmail,
    customerPhone: booking.customerPhone,
    deliveryAddress: booking.deliveryAddress,
    city: booking.city,
    state: booking.state,
    postalCode: booking.postalCode,
    eventLocation: booking.eventLocation,
    notes: booking.notes,
    rejectionReason: booking.rejectionReason,
    createdAt: booking.createdAt.toISOString(),
    items: booking.items.map((item) => ({
      id: item.id,
      quantity: item.quantity,
      unitPrice: item.unitPrice !== null ? Number(item.unitPrice) : null,
      securityDeposit:
        item.securityDeposit !== null ? Number(item.securityDeposit) : null,
      lineTotal: item.lineTotal !== null ? Number(item.lineTotal) : null,
      product: item.product,
    })),
    rentalDetail: booking.rentalDetail
      ? {
          startDate: booking.rentalDetail.startDate.toISOString(),
          endDate: booking.rentalDetail.endDate.toISOString(),
          durationDays: booking.rentalDetail.durationDays,
          bufferDays: booking.rentalDetail.bufferDays,
          rentalStatus: booking.rentalDetail.rentalStatus,
          returnDate: booking.rentalDetail.returnDate
            ? booking.rentalDetail.returnDate.toISOString()
            : null,
        }
      : null,
    quotation: booking.quotation
      ? {
          subtotal: Number(booking.quotation.subtotal),
          taxAmount: Number(booking.quotation.taxAmount),
          deliveryCharge: Number(booking.quotation.deliveryCharge),
          securityDeposit: Number(booking.quotation.securityDeposit),
          discountAmount: Number(booking.quotation.discountAmount),
          totalPayable: Number(booking.quotation.totalPayable),
          paymentInstructions: booking.quotation.paymentInstructions,
          paymentDeadline: booking.quotation.paymentDeadline.toISOString(),
          notes: booking.quotation.notes,
        }
      : null,
    payments: filterVisiblePayments(booking.payments).map((p) => ({
      id: p.id,
      amount: Number(p.amount),
      method: p.method,
      status: p.status,
      transactionReference: p.transactionReference,
      remarks: p.remarks,
      createdAt: p.createdAt.toISOString(),
      proofs: p.proofs,
    })),
    shipment: booking.shipment
      ? {
          status: booking.shipment.status,
          shippingPartner: booking.shipment.shippingPartner,
          trackingNumber: booking.shipment.trackingNumber,
          dispatchDate: booking.shipment.dispatchDate
            ? booking.shipment.dispatchDate.toISOString()
            : null,
          expectedDeliveryDate: booking.shipment.expectedDeliveryDate
            ? booking.shipment.expectedDeliveryDate.toISOString()
            : null,
          deliveredDate: booking.shipment.deliveredDate
            ? booking.shipment.deliveredDate.toISOString()
            : null,
          remarks: booking.shipment.remarks,
        }
      : null,
    statusHistory: booking.statusHistory.map((h) => ({
      id: h.id,
      toStatus: h.toStatus,
      note: h.note,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

export async function loadBookingAvailabilityChecks(
  booking: SerializedBookingDetail
): Promise<SerializedAvailabilityCheck[]> {
  return Promise.all(
    booking.items.map(async (item) => {
      if (booking.bookingType === "RENT" && booking.rentalDetail) {
        const check = await prisma.$transaction((tx) =>
          calculateRentalAvailability(
            tx,
            item.product.id,
            new Date(booking.rentalDetail!.startDate),
            new Date(booking.rentalDetail!.endDate),
            booking.id
          )
        );
        return {
          productId: item.product.id,
          requestedQuantity: item.quantity,
          sufficient: check.availableForWindow >= item.quantity,
          mode: "RENT" as const,
          availableForWindow: check.availableForWindow,
          bufferDays: check.bufferDays,
          conflicts: check.conflicts.map((c) => ({
            bookingId: c.bookingId,
            requestCode: c.requestCode,
            status: c.status,
            quantity: c.quantity,
            startDate: c.startDate.toISOString(),
            endDate: c.endDate.toISOString(),
          })),
        };
      }

      const available = item.product.inventory?.availableQuantity ?? 0;
      return {
        productId: item.product.id,
        requestedQuantity: item.quantity,
        sufficient: available >= item.quantity,
        mode: "BUY" as const,
        availableForWindow: available,
        bufferDays: 0,
        conflicts: [],
      };
    })
  );
}
