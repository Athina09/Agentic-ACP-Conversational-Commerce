import { NextResponse } from "next/server";
import { BUNDLE_TEMPLATES } from "@/lib/bundles";

export const runtime = "nodejs";

/** GET /api/bundles — available bundle types + their category decomposition. */
export async function GET() {
  return NextResponse.json({
    types: Object.keys(BUNDLE_TEMPLATES),
    templates: BUNDLE_TEMPLATES,
  });
}
