import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { orchestrateChat } from "@/lib/application/chat/orchestrate";
import { apiKeyFromRequest, hasServerLlmKey } from "@/lib/infrastructure/llm/keys";
import { chatRequestSchema } from "@/lib/infrastructure/http/schemas";
import { clientKey, rateLimit } from "@/lib/infrastructure/http/rate-limit";

export async function GET() {
  return NextResponse.json({
    hasServerKey: hasServerLlmKey(),
  });
}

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
    const body = chatRequestSchema.parse(raw);
    const result = await orchestrateChat({
      utterance: body.utterance,
      personalityId: body.personalityId,
      previous: body.previous as ConstraintSet | undefined,
      history: body.history,
      memory: body.memory as DiscoverMemory | undefined,
      apiKey: apiKeyFromRequest(req.headers),
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: error.issues[0]?.message ?? "Invalid request." }, { status: 400 });
    }
    return NextResponse.json({ error: "Chat didn’t go through." }, { status: 500 });
  }
}
