import { NextResponse } from "next/server";
import { buildBusinessProfile } from "@/lib/application/checkout/profile";

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return NextResponse.json(buildBusinessProfile(origin), {
    headers: {
      "Cache-Control": "public, max-age=60",
    },
  });
}
