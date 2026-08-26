import { NextResponse } from "next/server";
import { razorpayConfigured, razorpayPublicKeyId } from "@/lib/infrastructure/payments/razorpay";

export async function GET() {
  let testOnly = true;
  try {
    const keyId = razorpayPublicKeyId();
    testOnly = !keyId || keyId.startsWith("rzp_test_");
  } catch {
    testOnly = true;
  }
  return NextResponse.json({
    configured: razorpayConfigured(),
    test: testOnly,
  });
}
