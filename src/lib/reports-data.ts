import {
  format,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subDays,
  subMonths,
  subWeeks,
  subYears,
} from "date-fns";
import type { BookingStatus, PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type ReportPeriod = "daily" | "weekly" | "monthly" | "annually";

export function parseReportPeriod(raw?: string | null): ReportPeriod {
  const val = (raw ?? "").trim().toLowerCase();
  if (val === "daily" || val === "weekly" || val === "monthly" || val === "annually") {
    return val;
  }
  return "monthly";
}

export const REPORT_PERIOD_META: Record<
  ReportPeriod,
  { label: string; subtitle: string; bucketTitle: string }
> = {
  daily: {
    label: "Daily",
    subtitle: "Last 14 days breakdown",
    bucketTitle: "Day",
  },
  weekly: {
    label: "Weekly",
    subtitle: "Last 12 weeks breakdown",
    bucketTitle: "Week Starting",
  },
  monthly: {
    label: "Monthly",
    subtitle: "Last 12 months breakdown",
    bucketTitle: "Month",
  },
  annually: {
    label: "Annually",
    subtitle: "Last 5 years breakdown",
    bucketTitle: "Year",
  },
};

export interface ReportBucket {
  key: string;
  label: string;
  totalBookings: number;
  buyBookings: number;
  rentBookings: number;
  pendingCount: number;
  rejectedCount: number;
  verifiedRevenue: number;
  pendingValue: number;
}

export interface ReportRow {
  id: string;
  requestCode: string;
  bookingType: "BUY" | "RENT";
  customerName: string;
  customerEmail: string;
  productSku: string;
  productName: string;
  quantity: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  totalPayable: number | null;
  createdAt: string;
}

export interface AdminReportResult {
  period: ReportPeriod;
  rangeStart: string;
  totals: {
    bookings: number;
    buyBookings: number;
    rentBookings: number;
    verifiedRevenue: number;
    pendingValue: number;
    pendingCount: number;
  };
  byStatus: Record<string, number>;
  buckets: ReportBucket[];
  rows: ReportRow[];
}

function getBucketKey(date: Date, period: ReportPeriod): string {
  if (period === "daily") return format(startOfDay(date), "yyyy-MM-dd");
  if (period === "weekly") return format(startOfWeek(date, { weekStartsOn: 1 }), "yyyy-MM-dd");
  if (period === "monthly") return format(startOfMonth(date), "yyyy-MM");
  return format(startOfYear(date), "yyyy");
}

function seedBuckets(period: ReportPeriod, now: Date): {
  rangeStart: Date;
  buckets: ReportBucket[];
} {
  const buckets: ReportBucket[] = [];

  if (period === "daily") {
    const start = startOfDay(subDays(now, 13));
    for (let i = 13; i >= 0; i--) {
      const d = startOfDay(subDays(now, i));
      buckets.push({
        key: format(d, "yyyy-MM-dd"),
        label: format(d, "dd MMM"),
        totalBookings: 0,
        buyBookings: 0,
        rentBookings: 0,
        pendingCount: 0,
        rejectedCount: 0,
        verifiedRevenue: 0,
        pendingValue: 0,
      });
    }
    return { rangeStart: start, buckets };
  }

  if (period === "weekly") {
    const currentWeek = startOfWeek(now, { weekStartsOn: 1 });
    const start = subWeeks(currentWeek, 11);
    for (let i = 11; i >= 0; i--) {
      const d = subWeeks(currentWeek, i);
      buckets.push({
        key: format(d, "yyyy-MM-dd"),
        label: `Wk ${format(d, "dd MMM")}`,
        totalBookings: 0,
        buyBookings: 0,
        rentBookings: 0,
        pendingCount: 0,
        rejectedCount: 0,
        verifiedRevenue: 0,
        pendingValue: 0,
      });
    }
    return { rangeStart: start, buckets };
  }

  if (period === "monthly") {
    const currentMonth = startOfMonth(now);
    const start = subMonths(currentMonth, 11);
    for (let i = 11; i >= 0; i--) {
      const d = subMonths(currentMonth, i);
      buckets.push({
        key: format(d, "yyyy-MM"),
        label: format(d, "MMM yyyy"),
        totalBookings: 0,
        buyBookings: 0,
        rentBookings: 0,
        pendingCount: 0,
        rejectedCount: 0,
        verifiedRevenue: 0,
        pendingValue: 0,
      });
    }
    return { rangeStart: start, buckets };
  }

  const currentYear = startOfYear(now);
  const start = subYears(currentYear, 4);
  for (let i = 4; i >= 0; i--) {
    const d = subYears(currentYear, i);
    buckets.push({
      key: format(d, "yyyy"),
      label: format(d, "yyyy"),
      totalBookings: 0,
      buyBookings: 0,
      rentBookings: 0,
      pendingCount: 0,
      rejectedCount: 0,
      verifiedRevenue: 0,
      pendingValue: 0,
    });
  }
  return { rangeStart: start, buckets };
}

export async function buildAdminReport(period: ReportPeriod): Promise<AdminReportResult> {
  const now = new Date();
  const { rangeStart, buckets } = seedBuckets(period, now);
  const bucketMap = new Map<string, ReportBucket>(buckets.map((b) => [b.key, b]));

  const bookings = await prisma.bookingRequest.findMany({
    where: { createdAt: { gte: rangeStart } },
    orderBy: { createdAt: "desc" },
    include: {
      items: { include: { product: { select: { sku: true, name: true } } } },
      quotation: { select: { totalPayable: true } },
    },
  });

  const byStatus: Record<string, number> = {};
  let verifiedRevenue = 0;
  let pendingValue = 0;
  let pendingCount = 0;

  for (const b of bookings) {
    byStatus[b.status] = (byStatus[b.status] ?? 0) + 1;
    const totalPayable = b.quotation ? Number(b.quotation.totalPayable) : 0;
    const isVerified = b.paymentStatus === "PAYMENT_VERIFIED";
    const isPending = [
      "PENDING_ADMIN_VERIFICATION",
      "APPROVED_PAYMENT_PENDING",
      "PAYMENT_SUBMITTED",
      "PAYMENT_UNDER_VERIFICATION",
    ].includes(b.status);

    if (isVerified) verifiedRevenue += totalPayable;
    else if (isPending) {
      pendingCount += 1;
      pendingValue += totalPayable;
    }

    const bucket = bucketMap.get(getBucketKey(b.createdAt, period));
    if (bucket) {
      bucket.totalBookings += 1;
      if (b.bookingType === "BUY") bucket.buyBookings += 1;
      else bucket.rentBookings += 1;
      if (isPending) {
        bucket.pendingCount += 1;
        bucket.pendingValue += totalPayable;
      }
      if (b.status === "REJECTED") bucket.rejectedCount += 1;
      if (isVerified) bucket.verifiedRevenue += totalPayable;
    }
  }

  return {
    period,
    rangeStart: rangeStart.toISOString(),
    totals: {
      bookings: bookings.length,
      buyBookings: bookings.filter((b) => b.bookingType === "BUY").length,
      rentBookings: bookings.filter((b) => b.bookingType === "RENT").length,
      verifiedRevenue,
      pendingValue,
      pendingCount,
    },
    byStatus,
    buckets,
    rows: bookings.map((b) => ({
      id: b.id,
      requestCode: b.requestCode,
      bookingType: b.bookingType,
      customerName: b.customerName,
      customerEmail: b.customerEmail,
      productSku: b.items[0]?.product.sku ?? "—",
      productName: b.items[0]?.product.name ?? "<PRODUCT_NAME>",
      quantity: b.items.reduce((s, i) => s + i.quantity, 0),
      status: b.status,
      paymentStatus: b.paymentStatus,
      totalPayable: b.quotation ? Number(b.quotation.totalPayable) : null,
      createdAt: b.createdAt.toISOString(),
    })),
  };
}
