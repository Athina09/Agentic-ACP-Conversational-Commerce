import { NextResponse } from "next/server";
import { deleteSession, loadSession } from "@/lib/application/product-conversation/session-store";
import { clientKey, rateLimit } from "@/lib/infrastructure/http/rate-limit";
import { handleRouteError } from "@/lib/infrastructure/http/product-conversation-response";
import { summarizePreferences } from "@/lib/domain/product-conversation/search-queries";

export const runtime = "nodejs";

/** GET /api/product-conversation/:sessionId — resume an interview (e.g. after reload). */
export async function GET(_req: Request, { params }: { params: { sessionId: string } }) {
  try {
    const session = await loadSession(params.sessionId);
    if (!session) return NextResponse.json({ error: "Not found." }, { status: 404 });
    return NextResponse.json({
      sessionId: session.sessionId,
      category: session.category,
      normalizedProductName: session.normalizedProductName,
      attributes: session.attributes,
      askedAttributes: session.askedAttributes,
      skippedAttributes: session.skippedAttributes,
      questionCount: session.questionCount,
      readyToSearch: session.readyToSearch,
      searchQueries: session.searchQueries,
      preferenceSummary: summarizePreferences(session),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

/** DELETE /api/product-conversation/:sessionId — cancel / restart. */
export async function DELETE(req: Request, { params }: { params: { sessionId: string } }) {
  const { allowed } = rateLimit(`pconv:del:${clientKey(req)}`, 40, 60_000);
  if (!allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  try {
    await deleteSession(params.sessionId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
