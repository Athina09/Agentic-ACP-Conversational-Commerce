import { NextResponse } from "next/server";
import { runProductSearch } from "@/lib/application/product-conversation/search";
import { loadSession } from "@/lib/application/product-conversation/session-store";
import { clientKey, rateLimit } from "@/lib/infrastructure/http/rate-limit";
import {
  conversationError,
  handleRouteError,
} from "@/lib/infrastructure/http/product-conversation-response";
import { summarizePreferences } from "@/lib/domain/product-conversation/search-queries";

export const runtime = "nodejs";
export const maxDuration = 30;

/** POST /api/product-conversation/:sessionId/search — run the collected interview. */
export async function POST(req: Request, { params }: { params: { sessionId: string } }) {
  const { allowed } = rateLimit(`pconv:search:${clientKey(req)}`, 20, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again in a minute." },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  try {
    const session = await loadSession(params.sessionId);
    if (!session) {
      return conversationError("This search session has expired. Start a new search.", 404);
    }
    const outcome = await runProductSearch(session);
    return NextResponse.json({
      sessionId: session.sessionId,
      category: session.category,
      normalizedProductName: session.normalizedProductName,
      preferenceSummary: summarizePreferences(session),
      attributes: session.attributes,
      ...outcome,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
