import { NextResponse } from "next/server";
import { getGroceryExtras, setGroceryExtras, suggestGroceryBundle } from "@/lib/bundles";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * GET /api/bundles/grocery?maxBudget=1500
 * A re-order grocery bundle from past completed orders plus any items the
 * shopper pinned via Edit. `extras` is returned so the UI can show the chips.
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("maxBudget");
  const maxBudget = raw && Number(raw) > 0 ? Number(raw) : undefined;
  try {
    const [bundle, extras] = await Promise.all([suggestGroceryBundle(maxBudget), getGroceryExtras()]);
    return NextResponse.json({ ...bundle, extras });
  } catch (err) {
    console.error("grocery bundle failed:", err);
    return NextResponse.json({ error: "Could not build a grocery bundle." }, { status: 500 });
  }
}

/** PUT /api/bundles/grocery — body: { extras: string[] } — replace the pinned items. */
export async function PUT(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { extras?: unknown };
  const list = Array.isArray(body.extras) ? body.extras.map(String) : [];
  const extras = await setGroceryExtras(list);
  return NextResponse.json({ extras });
}
