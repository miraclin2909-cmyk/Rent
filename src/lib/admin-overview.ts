import { subMonths, format, startOfMonth, addDays } from "date-fns";
import type { BookingStatus, PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { filterVisiblePayments } from "@/lib/payment-options";

export interface AdminOverviewData {
  summary: {
    totalProducts: number;
    totalInventory: number;
    availableInventory: number;
    totalBookings: number;
    pendingRequests: number;
    approvedRequests: number;
    confirmedBookings: number;
    pendingPayments: number;
    completedOrders: number;
    verifiedRevenue: number;
  };
  charts: {
    monthly: Array<{
      key: string;
      label: string;
      total: number;
      buy: number;
      rent: number;
      revenue: number;
    }>;
    salesVsRental: Array<{ name: string; count: number }>;
    productUtilization: Array<{
      label: string;
      name: string;
      utilization: number;
      used: number;
      total: number;
    }>;
  };
  recentBookings: Array<{
    id: string;
    requestCode: string;
    customerName: string;
    bookingType: "BUY" | "RENT";
    status: BookingStatus;
    paymentStatus: PaymentStatus;
    createdAt: string;
    productName: string;
    productSku: string;
    totalPayable: number | null;
  }>;
  recentPayments: Array<{
    id: string;
    amount: number;
    status: PaymentStatus;
    method: string;
    transactionReference: string | null;
    createdAt: string;
    bookingRequestId: string;
    requestCode: string;
    customerName: string;
  }>;
  lowStockProducts: Array<{
    id: string;
    productId: string;
    sku: string;
    name: string;
    categoryName: string;
    availableQuantity: number;
    totalQuantity: number;
    reorderThreshold: number;
  }>;
  upcomingReturns: Array<{
    id: string;
    bookingId: string;
    requestCode: string;
    customerName: string;
    endDate: string;
    rentalStatus: string;
    productSku: string;
  }>;
  recentCustomers: Array<{
    id: string;
    fullName: string;
    email: string;
    companyName: string | null;
    createdAt: string;
    _count: { bookings: number };
  }>;
}

export async function getAdminOverviewData(): Promise<AdminOverviewData> {
  const now = new Date();
  const sixMonthsAgo = startOfMonth(subMonths(now, 5));

  const [
    totalProducts,
    inventoryAgg,
    allBookings,
    payments,
    lowStockInventory,
    upcomingReturns,
    recentCustomers,
    productsForUtil,
  ] = await Promise.all([
    prisma.product.count(),
    prisma.inventory.aggregate({
      _sum: {
        totalQuantity: true,
        availableQuantity: true,
        reservedQuantity: true,
        rentedQuantity: true,
        soldQuantity: true,
        damagedQuantity: true,
      },
    }),
    prisma.bookingRequest.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        items: { include: { product: { select: { sku: true, name: true } } } },
        rentalDetail: true,
        quotation: { select: { totalPayable: true } },
      },
    }),
    prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        bookingRequest: {
          select: { requestCode: true, customerName: true, bookingType: true },
        },
      },
    }),
    prisma.inventory.findMany({
      where: { availableQuantity: { lte: 3 } },
      orderBy: { availableQuantity: "asc" },
      take: 6,
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            category: { select: { name: true } },
          },
        },
      },
    }),
    prisma.rentalDetail.findMany({
      where: {
        endDate: { gte: subMonths(now, 1), lte: addDays(now, 30) },
        rentalStatus: { notIn: ["RETURNED", "INSPECTION_COMPLETED", "CLOSED"] },
      },
      orderBy: { endDate: "asc" },
      take: 6,
      include: {
        bookingRequest: {
          select: {
            id: true,
            requestCode: true,
            customerName: true,
            status: true,
            items: { include: { product: { select: { sku: true, name: true } } } },
          },
        },
      },
    }),
    prisma.user.findMany({
      where: { role: { name: "CUSTOMER" } },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: {
        id: true,
        fullName: true,
        email: true,
        companyName: true,
        createdAt: true,
        _count: { select: { bookings: true } },
      },
    }),
    prisma.product.findMany({
      take: 8,
      include: { inventory: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);

  const visiblePayments = filterVisiblePayments(payments);

  const summary = {
    totalProducts,
    totalInventory: inventoryAgg._sum.totalQuantity ?? 0,
    availableInventory: inventoryAgg._sum.availableQuantity ?? 0,
    totalBookings: allBookings.length,
    pendingRequests: allBookings.filter((b) => b.status === "PENDING_ADMIN_VERIFICATION").length,
    approvedRequests: allBookings.filter((b) => b.status === "APPROVED_PAYMENT_PENDING").length,
    confirmedBookings: allBookings.filter((b) =>
      ["CONFIRMED", "PROCESSING", "SHIPPED", "DELIVERED", "RENTAL_ACTIVE"].includes(b.status)
    ).length,
    pendingPayments: visiblePayments.filter((p) =>
      ["AWAITING_PAYMENT", "PAYMENT_SUBMITTED", "UNDER_VERIFICATION"].includes(p.status)
    ).length,
    completedOrders: allBookings.filter((b) => ["COMPLETED", "RETURNED"].includes(b.status)).length,
    verifiedRevenue: visiblePayments
      .filter((p) => p.status === "PAYMENT_VERIFIED")
      .reduce((sum, p) => sum + Number(p.amount), 0),
  };

  const monthBuckets = Array.from({ length: 6 }, (_, i) => {
    const date = subMonths(now, 5 - i);
    return {
      key: format(date, "yyyy-MM"),
      label: format(date, "MMM yy"),
      total: 0,
      buy: 0,
      rent: 0,
      revenue: 0,
    };
  });
  const bucketMap = new Map(monthBuckets.map((b) => [b.key, b]));

  for (const b of allBookings) {
    if (b.createdAt >= sixMonthsAgo) {
      const bucket = bucketMap.get(format(b.createdAt, "yyyy-MM"));
      if (bucket) {
        bucket.total += 1;
        if (b.bookingType === "BUY") bucket.buy += 1;
        else bucket.rent += 1;
      }
    }
  }

  for (const p of payments) {
    if (p.status === "PAYMENT_VERIFIED") {
      const refDate = p.verifiedAt ?? p.createdAt;
      if (refDate >= sixMonthsAgo) {
        const bucket = bucketMap.get(format(refDate, "yyyy-MM"));
        if (bucket) bucket.revenue += Number(p.amount);
      }
    }
  }

  const productUtilization = productsForUtil.map((p) => {
    const inv = p.inventory;
    const total = inv?.totalQuantity ?? 0;
    const used =
      (inv?.reservedQuantity ?? 0) + (inv?.rentedQuantity ?? 0) + (inv?.soldQuantity ?? 0);
    const pct = total > 0 ? Math.round((used / total) * 100) : 0;
    return { label: p.sku, name: p.name, utilization: pct, used, total };
  });

  const salesVsRental = [
    {
      name: "Purchase (Buy)",
      count: allBookings.filter((b) => b.bookingType === "BUY").length,
    },
    {
      name: "Rental (Rent)",
      count: allBookings.filter((b) => b.bookingType === "RENT").length,
    },
  ];

  return {
    summary,
    charts: {
      monthly: monthBuckets,
      salesVsRental,
      productUtilization,
    },
    recentBookings: allBookings.slice(0, 6).map((b) => ({
      id: b.id,
      requestCode: b.requestCode,
      customerName: b.customerName,
      bookingType: b.bookingType,
      status: b.status,
      paymentStatus: b.paymentStatus,
      createdAt: b.createdAt.toISOString(),
      productName: b.items[0]?.product.name ?? "<PRODUCT_NAME>",
      productSku: b.items[0]?.product.sku ?? "—",
      totalPayable: b.quotation ? Number(b.quotation.totalPayable) : null,
    })),
    recentPayments: visiblePayments.slice(0, 6).map((p) => ({
      id: p.id,
      amount: Number(p.amount),
      status: p.status,
      method: p.method,
      transactionReference: p.transactionReference,
      createdAt: p.createdAt.toISOString(),
      bookingRequestId: p.bookingRequestId,
      requestCode: p.bookingRequest.requestCode,
      customerName: p.bookingRequest.customerName,
    })),
    lowStockProducts: lowStockInventory.map((inv) => ({
      id: inv.id,
      productId: inv.product.id,
      sku: inv.product.sku,
      name: inv.product.name,
      categoryName: inv.product.category.name,
      availableQuantity: inv.availableQuantity,
      totalQuantity: inv.totalQuantity,
      reorderThreshold: inv.reorderThreshold,
    })),
    upcomingReturns: upcomingReturns.map((r) => ({
      id: r.id,
      bookingId: r.bookingRequest.id,
      requestCode: r.bookingRequest.requestCode,
      customerName: r.bookingRequest.customerName,
      endDate: r.endDate.toISOString(),
      rentalStatus: r.rentalStatus,
      productSku: r.bookingRequest.items[0]?.product.sku ?? "—",
    })),
    recentCustomers: recentCustomers.map((c) => ({
      ...c,
      createdAt: c.createdAt.toISOString(),
    })),
  };
}
