import { NextResponse } from "next/server";
import { getSetting, DEFAULT_COMPANY_SETTINGS, type CompanySettings } from "@/lib/settings";

export async function GET() {
  const company = await getSetting<CompanySettings>("company", DEFAULT_COMPANY_SETTINGS);
  return NextResponse.json({ company });
}
