import { NextResponse } from "next/server";
import { startConversation } from "@/lib/application/product-conversation/engine";
import { apiKeyFromRequest } from "@/lib/infrastructure/llm/keys";
import { productConversationStartSchema } from "@/lib/infrastructure/http/schemas";
import { clientKey, rateLimit } from "@/lib/infrastructure/http/rate-limit";
import {
  handleRouteError,
  turnPayload,
} from "@/lib/infrastructure/http/product-conversation-response";

export const runtime = "nodejs";

/** POST /api/product-conversation/start — begin an interview from a broad query. */
export async function POST(req: Request) {
  const { allowed } = rateLimit(`pconv:start:${clientKey(req)}`, 20, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const body = productConversationStartSchema.parse(await req.json());
    const turn = await startConversation({
      query: body.query,
      country: body.country,
      currency: body.currency,
      location: body.location ?? null,
      apiKey: apiKeyFromRequest(req.headers),
    });
    return NextResponse.json(turnPayload(turn));
  } catch (error) {
    return handleRouteError(error);
  }
}
