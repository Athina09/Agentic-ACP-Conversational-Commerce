import { NextRequest, NextResponse } from "next/server";
import {
  fetchFittingCatalog,
  warmFittingCatalog,
  type FittingMerchant,
} from "@/lib/fitting-room/catalog";
import { quickCommerceConfigured } from "@/lib/infrastructure/merchants/quickcommerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseMerchant(raw: string | null): FittingMerchant {
  const v = (raw || "all").trim().toLowerCase();
  if (v === "amazon") return "Amazon";
  if (v === "flipkart") return "Flipkart";
  return "all";
}

/** GET /api/fitting-room/products?q=sarees&merchant=all|Amazon|Flipkart */
export async function GET(req: NextRequest) {
  if (!quickCommerceConfigured()) {
    return NextResponse.json(
      {
        products: [],
        error:
          "Quick Commerce is not configured. Set QUICKCOMMERCE_ENABLED=true and QUICKCOMMERCE_API_KEY.",
      },
      { status: 503 }
    );
  }

  const q = req.nextUrl.searchParams.get("q") || "jackets";
  const merchant = parseMerchant(req.nextUrl.searchParams.get("merchant"));
  const result = await fetchFittingCatalog({
    query: q,
    merchant,
    limit: 16,
  });

  // Warm common chips after first request (non-blocking)
  if (!result.cached) {
    queueMicrotask(() => warmFittingCatalog(["jackets", "sarees", "dresses", "kurtis"]));
  }

  return NextResponse.json(
    {
      products: result.products,
      query: result.query,
      merchants: result.merchants,
      merchant,
      count: result.products.length,
      cached: Boolean(result.cached),
      partial: Boolean(result.partial),
    },
    {
      headers: {
        // Browser can reuse for a minute; server TTL covers longer
        "Cache-Control": result.cached
          ? "private, max-age=60, stale-while-revalidate=120"
          : "private, max-age=15, stale-while-revalidate=60",
      },
    }
  );
}
