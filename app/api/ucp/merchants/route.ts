import { NextResponse } from "next/server";
import { discoverConfiguredMerchants } from "@/lib/infrastructure/ucp/remote-merchants";

export async function GET() {
  const merchants = await discoverConfiguredMerchants();
  return NextResponse.json({
    ucp: { version: "2026-04-08" },
    message:
      "ACP/UCP agents only search merchants listed in UCP_MERCHANT_ORIGINS that publish /.well-known/ucp. A Grok API key does not unlock Amazon or Flipkart.",
    merchants,
  });
}
