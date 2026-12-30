import { NextResponse } from "next/server";
import type { PaymentStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { filterVisiblePayments } from "@/lib/payment-options";
import { handleApiError } from "@/lib/api-utils";

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status")?.trim() || "";

    const allPayments = await prisma.payment.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        proofs: true,
        verifiedBy: { select: { fullName: true } },
        bookingRequest: {
          select: {
            id: true,
            requestCode: true,
            bookingType: true,
            status: true,
            customerName: true,
            customerEmail: true,
            customerPhone: true,
            items: { include: { product: { select: { sku: true, name: true } } } },
          },
        },
      },
    });

    const visible = filterVisiblePayments(allPayments);
    const filtered = status
      ? visible.filter((p) => p.status === (status as PaymentStatus))
      : visible;

    return NextResponse.json({
      payments: filtered.map((p) => ({
        ...p,
        amount: Number(p.amount),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
