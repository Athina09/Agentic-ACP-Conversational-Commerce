import { NextResponse } from "next/server";
import { hasServerLlmKey } from "@/lib/infrastructure/llm/keys";
import { quickCommerceConfigured } from "@/lib/infrastructure/merchants/quickcommerce";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    services: {
      llm: hasServerLlmKey(),
      quickcommerce: quickCommerceConfigured(),
      razorpay: Boolean(process.env.RAZORPAY_KEY_ID),
    },
    version: process.env.npm_package_version || "0.1.0",
  });
}
