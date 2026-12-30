import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { calculateRentalAvailability } from "@/lib/inventory";
import { handleApiError } from "@/lib/api-utils";
import { parseDateOnlyUtc } from "@/lib/rental-dates";

const checkSchema = z.object({
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  quantity: z.coerce.number().int().min(1).default(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await request.json();
    const data = checkSchema.parse(body);

    const startDate = parseDateOnlyUtc(data.startDate);
    const endDate = parseDateOnlyUtc(data.endDate);
    if (!startDate || !endDate || endDate < startDate) {
      return NextResponse.json(
        { error: "Please provide a valid date range where end date is not earlier than start date." },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction((tx) =>
      calculateRentalAvailability(tx, id, startDate, endDate)
    );

    return NextResponse.json({
      available: result.availableForWindow >= data.quantity,
      requestedQuantity: data.quantity,
      availableForWindow: result.availableForWindow,
      bufferDays: result.bufferDays,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
