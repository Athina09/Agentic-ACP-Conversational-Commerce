import { NextResponse } from "next/server";
import type { DiscoverMemory } from "@/lib/domain/shopping/memory";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { orchestrateChat } from "@/lib/application/chat/orchestrate";
import { apiKeyFromRequest, hasServerLlmKey } from "@/lib/infrastructure/llm/keys";

export async function GET() {
  return NextResponse.json({
    hasServerKey: hasServerLlmKey(),
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (!body || typeof body.utterance !== "string" || body.utterance.trim() === "") {
      return NextResponse.json({ error: "Say something first." }, { status: 400 });
    }
    const result = await orchestrateChat({
      utterance: body.utterance,
      personalityId: typeof body.personalityId === "string" ? body.personalityId : "ava",
      previous:
        body.previous && typeof body.previous === "object" ? (body.previous as ConstraintSet) : undefined,
      history: body.history,
      memory: body.memory && typeof body.memory === "object" ? (body.memory as DiscoverMemory) : undefined,
      apiKey: apiKeyFromRequest(req.headers),
    });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ error: "Chat didn’t go through." }, { status: 400 });
  }
}
