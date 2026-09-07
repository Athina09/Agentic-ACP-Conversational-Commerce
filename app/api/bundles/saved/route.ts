import { NextResponse } from "next/server";
import { deleteSavedBundle, listSavedBundles, saveBundle } from "@/lib/bundles/saved";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/bundles/saved — the shopper's named custom bundles. */
export async function GET() {
  return NextResponse.json({ saved: await listSavedBundles() });
}

/** POST /api/bundles/saved — body: { name, categories: string[], maxBudget? }. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    name?: unknown;
    categories?: unknown;
    maxBudget?: unknown;
  };
  try {
    const saved = await saveBundle({
      name: String(body.name ?? ""),
      categories: Array.isArray(body.categories) ? body.categories.map(String) : [],
      maxBudget: typeof body.maxBudget === "number" ? body.maxBudget : undefined,
    });
    return NextResponse.json({ saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save bundle." },
      { status: 400 }
    );
  }
}

/** DELETE /api/bundles/saved?id=sb_xxx */
export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });
  return NextResponse.json({ saved: await deleteSavedBundle(id) });
}
