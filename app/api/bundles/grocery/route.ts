import { NextResponse } from "next/server";
import { suggestGroceryBundle } from "@/lib/bundles";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * GET /api/bundles/grocery?maxBudget=1500
 * A re-order grocery bundle built from the shopper's past completed orders
 * (falls back to a standard grocery basket when there's no history yet).
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("maxBudget");
  const maxBudget = raw && Number(raw) > 0 ? Number(raw) : undefined;
  try {
    return NextResponse.json(await suggestGroceryBundle(maxBudget));
  } catch (err) {
    console.error("grocery bundle failed:", err);
    return NextResponse.json({ error: "Could not build a grocery bundle." }, { status: 500 });
  }
}
