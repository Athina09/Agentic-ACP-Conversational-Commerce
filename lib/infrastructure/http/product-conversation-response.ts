/**
 * Shared response shaping + error handling for the /api/product-conversation
 * endpoints so every route returns a consistent envelope.
 */

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { TurnResponse } from "@/lib/application/product-conversation/engine";
import { summarizePreferences } from "@/lib/domain/product-conversation/search-queries";
import { attributeLabel } from "@/lib/domain/product-conversation/category-schemas";

export function conversationError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function handleRouteError(error: unknown) {
  if (error instanceof ZodError) {
    return conversationError(error.issues[0]?.message ?? "Invalid request.", 400);
  }
  return conversationError("Something went wrong handling the conversation.", 500);
}

/** Public view of a turn — never leaks internal fields the client shouldn't see. */
export function turnPayload(turn: TurnResponse) {
  const { session, result } = turn;
  return {
    sessionId: session.sessionId,
    category: session.category,
    normalizedProductName: session.normalizedProductName,
    attributes: session.attributes,
    askedAttributes: session.askedAttributes,
    skippedAttributes: session.skippedAttributes,
    questionCount: session.questionCount,
    preferenceSummary: summarizePreferences(session),
    result: {
      category: result.category,
      normalizedProductName: result.normalizedProductName,
      extractedAttributes: result.extractedAttributes,
      missingRequiredAttributes: result.missingRequiredAttributes,
      missingRequiredLabels: result.missingRequiredAttributes.map(attributeLabel),
      nextQuestion: result.nextQuestion,
      readyToSearch: result.readyToSearch,
      searchQueries: result.searchQueries,
    },
    usedLlm: turn.usedLlm,
    correction: turn.correction ?? false,
    resetFromNewProduct: turn.resetFromNewProduct ?? false,
  };
}
