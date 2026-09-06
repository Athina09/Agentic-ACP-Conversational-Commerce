import { NextRequest, NextResponse } from "next/server";
import { parseIntentHeuristic } from "@/lib/domain/shopping/intent";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * POST /api/cosmetics-room/shop — keyword search for beauty products using the
 * same catalog the shop assistant uses (Quick Commerce + SERP web search), so
 * results span every brand and carry images. Fed by the Cosmetics Room: the
 * shopper's own text ("lipstick", "concealer for redness") plus chips derived
 * from their skin analysis / foundation shade.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { query?: unknown };
  const q = typeof body.query === "string" ? body.query.trim().slice(0, 120) : "";
  if (!q) return NextResponse.json({ error: "Say what to search for." }, { status: 400 });

  const base = parseIntentHeuristic(q);
  const constraints = {
    ...base,
    searchQuery: q,
    category: base.category ?? "beauty",
    requestedCount: 12,
    rawUtterance: q,
  };

  try {
    const { products, meta } = await searchMerchantCatalog(constraints);
    return NextResponse.json({
      query: q,
      products: products.slice(0, 12),
      sources: (meta.merchants ?? []).filter((m) => m.ok).map((m) => m.name),
    });
  } catch (err) {
    console.error("Cosmetics shop search failed:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Search failed. Try again." },
      { status: 500 }
    );
  }
}
