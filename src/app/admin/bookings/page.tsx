import { redirect } from "next/navigation";
import { BookingStatus, Prisma, type BookingType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAdminSession, isAdminRole } from "@/lib/auth";
import { AdminShell } from "@/components/AdminShell";
import {
  AdminBookingsClient,
  type AdminBookingRow,
} from "@/components/AdminBookingsClient";

export const dynamic = "force-dynamic";

const VALID_BOOKING_STATUSES = new Set<string>(Object.values(BookingStatus));

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAdminSession();
  if (!session || !isAdminRole(session.role)) {
    redirect("/admin/login?next=/admin/bookings");
  }

  const sp = await searchParams;
  const view = typeof sp.view === "string" ? sp.view.trim() : "";
  const status = typeof sp.status === "string" ? sp.status.trim() : "";
  const type = typeof sp.type === "string" ? sp.type.trim().toUpperCase() : "";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const statusError = typeof sp.statusError === "string" ? sp.statusError.trim() : "";

  const where: Prisma.BookingRequestWhereInput = {};
  let invalidStatus = false;

  if (view === "approved") {
    where.status = {
      in: [
        "APPROVED_PAYMENT_PENDING",
        "PAYMENT_SUBMITTED",
        "PAYMENT_UNDER_VERIFICATION",
        "CONFIRMED",
        "PROCESSING",
        "SHIPPED",
        "DELIVERED",
        "RENTAL_ACTIVE",
      ],
    };
  } else if (status) {
    if (VALID_BOOKING_STATUSES.has(status)) {
      where.status = status as BookingStatus;
    } else {
      invalidStatus = true;
    }
  }

  if (type === "BUY" || type === "RENT") {
    where.bookingType = type as BookingType;
  }

  if (q) {
    where.OR = [
      { requestCode: { contains: q, mode: "insensitive" } },
      { customerName: { contains: q, mode: "insensitive" } },
      { customerEmail: { contains: q, mode: "insensitive" } },
      {
        items: {
          some: {
            product: {
              OR: [
                { sku: { contains: q, mode: "insensitive" } },
                { name: { contains: q, mode: "insensitive" } },
              ],
            },
          },
        },
      },
    ];
  }

  const rows = invalidStatus
    ? []
    : await prisma.bookingRequest.findMany({
        where,
        orderBy: { createdAt: "desc" },
        include: {
          items: {
            include: {
              product: {
                select: {
                  sku: true,
                  name: true,
                  images: { orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }], take: 1 },
                },
              },
            },
          },
          rentalDetail: { select: { startDate: true, endDate: true } },
        },
      });

  const initialBookings: AdminBookingRow[] = rows.map((b) => ({
    id: b.id,
    requestCode: b.requestCode,
    customerName: b.customerName,
    bookingType: b.bookingType,
    status: b.status,
    createdAt: b.createdAt.toISOString(),
    items: b.items.map((item) => ({
      quantity: item.quantity,
      product: {
        sku: item.product.sku,
        name: item.product.name,
        images: item.product.images.map((img) => ({ url: img.url })),
      },
    })),
    rentalDetail: b.rentalDetail
      ? {
          startDate: b.rentalDetail.startDate.toISOString(),
          endDate: b.rentalDetail.endDate.toISOString(),
        }
      : null,
  }));

  return (
    <AdminShell
      title={view === "approved" ? "Approved Bookings" : "Booking Requests"}
      subtitle="Review customer purchase & rental requests, check availability, and issue quotations"
    >
      <AdminBookingsClient
        initialBookings={initialBookings}
        initialView={view}
        initialStatus={status}
        initialType={type === "BUY" || type === "RENT" ? type : ""}
        initialQ={q}
        initialStatusError={statusError}
      />
    </AdminShell>
  );
}
