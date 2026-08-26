import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { discoverProducts } from "@/lib/application/shopping/discover";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import { apiKeyFromRequest } from "@/lib/infrastructure/llm/keys";
import { discoverRequestSchema } from "@/lib/infrastructure/http/schemas";
import { clientKey, rateLimit } from "@/lib/infrastructure/http/rate-limit";

export async function POST(req: Request) {
  const { allowed } = rateLimit(clientKey(req), 30, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const raw = await req.json();
    const body = discoverRequestSchema.parse(raw);
    const result = await discoverProducts({
      utterance: body.utterance,
      previous: body.previous as ConstraintSet | undefined,
      history: (body.history ?? []) as { role: string; text: string }[],
      memory: body.memory as DiscoverMemory | undefined,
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
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
    }
    return NextResponse.json({ error: "Invalid JSON body or server error." }, { status: 400 });
  }
}
