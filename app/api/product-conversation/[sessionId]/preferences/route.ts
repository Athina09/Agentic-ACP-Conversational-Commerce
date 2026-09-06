import { NextResponse } from "next/server";
import { patchPreferences } from "@/lib/application/product-conversation/engine";
import { apiKeyFromRequest } from "@/lib/infrastructure/llm/keys";
import { productConversationPreferencesSchema } from "@/lib/infrastructure/http/schemas";
import { clientKey, rateLimit } from "@/lib/infrastructure/http/rate-limit";
import {
  conversationError,
  handleRouteError,
  turnPayload,
} from "@/lib/infrastructure/http/product-conversation-response";

export const runtime = "nodejs";

/** PATCH /api/product-conversation/:sessionId/preferences — edit collected answers. */
export async function PATCH(req: Request, { params }: { params: { sessionId: string } }) {
  const { allowed } = rateLimit(`pconv:patch:${clientKey(req)}`, 40, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const body = productConversationPreferencesSchema.parse(await req.json());
    const turn = await patchPreferences({
      sessionId: params.sessionId,
      attributes: body.attributes,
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
