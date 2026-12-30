import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getAdminOverviewData } from "@/lib/admin-overview";
import { handleApiError } from "@/lib/api-utils";

export async function GET() {
  try {
    await requireAdmin();
    const overview = await getAdminOverviewData();
    return NextResponse.json(overview);
  } catch (error) {
    return handleApiError(error);
  }
}
