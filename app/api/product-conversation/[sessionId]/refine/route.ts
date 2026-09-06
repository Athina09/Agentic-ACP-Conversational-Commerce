import { NextResponse } from "next/server";
import { refineConversation } from "@/lib/application/product-conversation/engine";
import { apiKeyFromRequest } from "@/lib/infrastructure/llm/keys";
import { productConversationRefineSchema } from "@/lib/infrastructure/http/schemas";
import { clientKey, rateLimit } from "@/lib/infrastructure/http/rate-limit";
import {
  conversationError,
  handleRouteError,
  turnPayload,
} from "@/lib/infrastructure/http/product-conversation-response";

export const runtime = "nodejs";

/** POST /api/product-conversation/:sessionId/refine — one free-text refinement, then ready to search. */
export async function POST(req: Request, { params }: { params: { sessionId: string } }) {
  const { allowed } = rateLimit(`pconv:refine:${clientKey(req)}`, 40, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const body = productConversationRefineSchema.parse(await req.json());
    const turn = await refineConversation({
      sessionId: params.sessionId,
      text: body.text,
      apiKey: apiKeyFromRequest(req.headers),
    });
    if ("notFound" in turn) {
      return conversationError("This search session has expired. Start a new search.", 404);
    }
    return NextResponse.json(turnPayload(turn));
  } catch (error) {
    return handleRouteError(error);
  }
}
