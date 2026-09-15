import { NextRequest, NextResponse } from "next/server";
import {
  PerplexityCosmeticsError,
  perplexityCosmeticsConfigured,
  recommendFoundation,
  recommendJewelry,
} from "@/lib/fitting-room/perplexity-cosmetics";
import { SkinScanError, runSkinScan, skinScanHealthy } from "@/lib/fitting-room/skin-scan";

export const runtime = "nodejs";
// A free-tier skin-scan host (Render) can take 50s+ to wake from a cold start
// before it even begins processing the image — 60s was cutting that close.
// The project's own Fluid Compute default is 300s; this route just needs to
// not be tighter than the thing it's waiting on.
export const maxDuration = 120;

/**
 * GET /api/cosmetics-room — which features are usable right now.
 *  - skin analysis  -> the local skin-scan service (services/skin-scan), no key
 *  - foundation / jewelry -> Perplexity vision (PERPLEXITY_API_KEY)
 */
export async function GET() {
  const perplexity = perplexityCosmeticsConfigured();
  const skinAnalysis = await skinScanHealthy();
  return NextResponse.json({
    configured: perplexity || skinAnalysis,
    skinAnalysis,
    foundation: perplexity,
    jewelry: perplexity,
  });
}

/**
 * POST /api/cosmetics-room — one of:
 *  - action=skin-analysis -> proxied to skin-scan: 7 scores + heatmap overlays
 *  - action=foundation | jewelry -> Perplexity shade / piece recommendation
 * `personImage` (a File) is required for all three.
 */
export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart form data." }, { status: 400 });
  }

  const action = form.get("action");
  const personFile = form.get("personImage");
  if (!(personFile instanceof File)) {
    return NextResponse.json({ error: "Missing personImage file." }, { status: 400 });
  }

  try {
    if (action === "skin-analysis") {
      const result = await runSkinScan(personFile);
      return NextResponse.json(result);
    }

    if (action === "foundation" || action === "jewelry") {
      if (!perplexityCosmeticsConfigured()) {
        return NextResponse.json(
          { error: "PERPLEXITY_API_KEY is not set. Add it to .env.local." },
          { status: 500 }
        );
      }
      const result =
        action === "foundation"
          ? await recommendFoundation(personFile)
          : await recommendJewelry(personFile);
      return NextResponse.json(result);
    }

    return NextResponse.json(
      { error: "Unknown action. Use skin-analysis, foundation, or jewelry." },
      { status: 400 }
    );
  } catch (err) {
    console.error("Cosmetics room request failed:", err);
    if (err instanceof SkinScanError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof PerplexityCosmeticsError) {
      const status = err.status >= 400 && err.status < 600 ? err.status : 500;
      return NextResponse.json({ error: err.message }, { status });
    }
    const message = err instanceof Error ? err.message : "Request failed. Please try again.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
