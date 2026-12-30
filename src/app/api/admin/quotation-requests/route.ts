import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { handleApiError } from "@/lib/api-utils";
import {
  listQuotationRequests,
  type QuotationRequestStatus,
  type QuotationRequestType,
} from "@/lib/quotation-requests-store";

const VALID_TYPES = new Set<string>(["PURCHASE", "RENTAL"]);
const VALID_STATUSES = new Set<string>([
  "PENDING_ADMIN_REVIEW",
  "APPROVED_QUOTED",
  "REJECTED",
]);

export async function GET(request: Request) {
  try {
    await requireAdmin();
    const { searchParams } = new URL(request.url);
    const rawType = searchParams.get("type")?.trim().toUpperCase() || "";
    const rawStatus = searchParams.get("status")?.trim().toUpperCase() || "";
    const q = searchParams.get("q")?.trim() || "";

    const quotations = await listQuotationRequests({
      requestType: VALID_TYPES.has(rawType) ? (rawType as QuotationRequestType) : undefined,
      status: VALID_STATUSES.has(rawStatus) ? (rawStatus as QuotationRequestStatus) : undefined,
      q: q || undefined,
    });

    return NextResponse.json({ quotations });
  } catch (error) {
    return handleApiError(error);
  }
}
