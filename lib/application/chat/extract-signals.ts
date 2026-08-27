import {
  extractSignalsHeuristic,
  mergeSignals,
  parseSignalsJson,
  type SignalPick,
  type TurnSignals,
} from "@/lib/domain/chat/signals";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { completeChat, stripJsonFences, type ChatMessage } from "@/lib/infrastructure/llm/client";
import { resolveApiKey } from "@/lib/infrastructure/llm/keys";

const EXTRACT_SYSTEM = `Extract shopping-conversation signals from this turn. Return ONLY JSON with this shape:
{
  "explicit_intent": "shop|compare|refine|confirm|cancel|smalltalk|complaint",
  "hard_constraints": {"budget_max": number|null, "category": string|null, "exclude": string[]},
  "soft_signals": {"occasion": string|null, "style_words": string[], "urgency": string|null},
  "emotional_tone": "excited|anxious|frustrated|neutral|disappointed|rushed",
  "confidence_in_reading": "high|medium|low",
  "reacted_to_earlier": {"liked": string[], "disliked": string[]}
}
Rules:
- hard_constraints are filters (budget, category, materials they ruled out).
- soft_signals are preferences (occasion, style phrasing, when they need it).
- liked/disliked may be item ids from last picks, or short reasons like "too expensive".
- Excitement ("omg that's perfect") is NOT confirm. confirm only if they explicitly agree to pay/place the order.
- Do not invent constraints the shopper did not imply. Empty arrays/nulls are fine.`;

export async function extractTurnSignals(input: {
  utterance: string;
  history?: { role: string; text: string }[];
  previous?: TurnSignals;
  recentPicks?: SignalPick[];
  constraints?: ConstraintSet;
  apiKey?: string;
}): Promise<TurnSignals> {
  const heuristic = extractSignalsHeuristic(input.utterance, {
    previous: input.previous,
    history: input.history,
    recentPicks: input.recentPicks,
    constraints: input.constraints,
  });
  const apiKey = resolveApiKey(input.apiKey);
  if (!apiKey) return mergeSignals(input.previous, heuristic);

  const prior = (input.history ?? [])
    .filter((turn) => turn.text?.trim() && (turn.role === "user" || turn.role === "assistant"))
    .slice(-8)
    .map((turn) => `${turn.role}: ${turn.text.trim().slice(0, 240)}`)
    .join("\n");

  const messages: ChatMessage[] = [
    { role: "system", content: EXTRACT_SYSTEM },
    {
      role: "user",
      content: JSON.stringify({
        shopperJustSaid: input.utterance,
        previousSignals: input.previous ?? null,
        lastPicks: input.recentPicks ?? [],
        recentThread: prior || null,
      }),
    },
  ];

  const content = await completeChat({
    apiKey,
    timeoutMs: 2200,
    json: true,
    fast: true,
    maxModels: 1,
    temperature: 0.1,
    messages,
  });
  const llm = parseSignalsJson(content ? stripJsonFences(content) : null);
  return mergeSignals(input.previous, heuristic, llm);
}
