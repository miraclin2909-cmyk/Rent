import { NextResponse } from "next/server";
import { getRazorpayConfig } from "@/lib/razorpay";

export async function GET() {
  const config = getRazorpayConfig();
  return NextResponse.json({
    enabled: config.configured,
    isTestMode: config.isTestMode,
    keyId: config.configured ? config.keyId : null,
  });
}
