import { NextRequest, NextResponse } from "next/server";
import {
  PerplexityCosmeticsError,
  analyzeSkin,
  perplexityCosmeticsConfigured,
  recommendFoundation,
  recommendJewelry,
} from "@/lib/fitting-room/perplexity-cosmetics";

export const runtime = "nodejs";
export const maxDuration = 60;

const NOT_CONFIGURED = {
  error: "PERPLEXITY_API_KEY is not set. Add it to .env.local.",
};

/** GET /api/cosmetics-room — whether the Perplexity-powered cosmetics features are usable. */
export async function GET() {
  const configured = perplexityCosmeticsConfigured();
  return NextResponse.json({
    configured,
    skinAnalysis: configured,
    foundation: configured,
    jewelry: configured,
  });
}

/** POST /api/cosmetics-room — skin analysis, foundation shade recommendation, or
 * jewelry recommendation, all via Perplexity's vision-capable `sonar` model.
 * `action` selects the mode; `personImage` is required for all three. This is a
 * text/analysis recommendation, not a rendered try-on image. */
export async function POST(req: NextRequest) {
  if (!perplexityCosmeticsConfigured()) {
    return NextResponse.json(NOT_CONFIGURED, { status: 500 });
  }

  try {
    const form = await req.formData();
    const action = form.get("action");
    const personFile = form.get("personImage");

    if (!(personFile instanceof File)) {
      return NextResponse.json({ error: "Missing personImage file." }, { status: 400 });
    }

    if (action === "skin-analysis") {
      const result = await analyzeSkin(personFile);
      return NextResponse.json(result);
    }

    if (action === "foundation") {
      const result = await recommendFoundation(personFile);
      return NextResponse.json(result);
    }

    if (action === "jewelry") {
      const result = await recommendJewelry(personFile);
      return NextResponse.json(result);
    }

    return NextResponse.json(
      { error: "Unknown action. Use skin-analysis, foundation, or jewelry." },
      { status: 400 }
    );
  } catch (err) {
    console.error("Cosmetics room request failed:", err);
    if (err instanceof PerplexityCosmeticsError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status >= 400 && err.status < 600 ? err.status : 500 }
      );
    }
    const message = err instanceof Error ? err.message : "Request failed. Please try again.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
