import { NextResponse } from "next/server";
import { answerConversation } from "@/lib/application/product-conversation/engine";
import { apiKeyFromRequest } from "@/lib/infrastructure/llm/keys";
import { productConversationAnswerSchema } from "@/lib/infrastructure/http/schemas";
import { clientKey, rateLimit } from "@/lib/infrastructure/http/rate-limit";
import {
  conversationError,
  handleRouteError,
  turnPayload,
} from "@/lib/infrastructure/http/product-conversation-response";

export const runtime = "nodejs";

/** POST /api/product-conversation/:sessionId/answer — submit one answer. */
export async function POST(req: Request, { params }: { params: { sessionId: string } }) {
  const { allowed } = rateLimit(`pconv:answer:${clientKey(req)}`, 60, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const body = productConversationAnswerSchema.parse(await req.json());
    const turn = await answerConversation({
      sessionId: params.sessionId,
      attribute: body.attribute,
      value: body.value,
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
