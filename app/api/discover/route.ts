import { NextResponse } from "next/server";
import { discoverProducts } from "@/lib/application/shopping/discover";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import { apiKeyFromRequest } from "@/lib/infrastructure/llm/keys";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body || typeof body.utterance !== "string" || body.utterance.trim() === "") {
      return NextResponse.json(
        { error: "Missing or invalid 'utterance' in request body." },
        { status: 400 }
      );
    }
    const previous =
      body.previous && typeof body.previous === "object" ? (body.previous as ConstraintSet) : undefined;
    const history = Array.isArray(body.history) ? body.history : [];
    const memory =
      body.memory && typeof body.memory === "object" ? (body.memory as DiscoverMemory) : undefined;
    const result = await discoverProducts({
      utterance: body.utterance.trim(),
      previous,
      history,
      memory,
      apiKey: apiKeyFromRequest(req.headers),
    });
    return NextResponse.json({
      ...result,
      protocol: {
        acp: "discover",
        ucp: "dev.ucp.shopping.catalog.search",
        market: "IN",
        currency: "INR",
        query: result.constraints.searchQuery,
      },
    });
  } catch {
    return NextResponse.json({ error: "Invalid JSON body or server error." }, { status: 400 });
  }
}
