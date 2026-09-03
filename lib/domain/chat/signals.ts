import { classifyIntent } from "@/lib/domain/chat/intent-classify";
import { looksLikeEnthusiasm, wantsToStop } from "@/lib/domain/chat/intents";
import { parseBudget } from "@/lib/domain/shopping/intent";
import { inferCategory, inferOccasion } from "@/lib/domain/taxonomy";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

export type ExplicitIntent =
  | "shop"
  | "compare"
  | "refine"
  | "confirm"
  | "cancel"
  | "smalltalk"
  | "complaint";

export type EmotionalTone =
  | "excited"
  | "anxious"
  | "frustrated"
  | "neutral"
  | "disappointed"
  | "rushed";

export type ReadingConfidence = "high" | "medium" | "low";

export type HardConstraints = {
  budget_max?: number;
  category?: string;
  exclude?: string[];
};

export type SoftSignals = {
  occasion?: string;
  style_words?: string[];
  urgency?: string;
};

export type ReactedToEarlier = {
  liked: string[];
  disliked: string[];
};

export type TurnSignals = {
  explicit_intent: ExplicitIntent;
  hard_constraints: HardConstraints;
  soft_signals: SoftSignals;
  emotional_tone: EmotionalTone;
  confidence_in_reading: ReadingConfidence;
  reacted_to_earlier: ReactedToEarlier;
};

export type SignalPick = { id: string; name: string; price: number };

export type SignalContext = {
  previous?: TurnSignals;
  history?: { role: string; text: string }[];
  recentPicks?: SignalPick[];
  constraints?: ConstraintSet;
};

const INTENTS: ExplicitIntent[] = [
  "shop",
  "compare",
  "refine",
  "confirm",
  "cancel",
  "smalltalk",
  "complaint",
];
const TONES: EmotionalTone[] = [
  "excited",
  "anxious",
  "frustrated",
  "neutral",
  "disappointed",
  "rushed",
];
const CONFIDENCES: ReadingConfidence[] = ["high", "medium", "low"];

const STYLE_WORDS = [
  "elegant",
  "flashy",
  "subtle",
  "quiet",
  "loud",
  "bright",
  "simple",
  "minimal",
  "classy",
  "cute",
  "modest",
  "formal",
  "casual",
  "festive",
  "cotton",
  "silk",
  "linen",
  "leather",
  "matte",
  "printed",
  "plain",
  "straight",
  "bodycon",
];

const EXCLUDE_NOUNS = [
  "synthetic",
  "polyester",
  "nylon",
  "plastic",
  "faux",
  "leather",
  "silk",
  "chiffon",
  "print",
  "prints",
  "sequin",
  "sequins",
];

function unique(values: string[], limit = 8) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const next = value.trim().toLowerCase();
    if (!next || seen.has(next)) continue;
    seen.add(next);
    out.push(next);
    if (out.length >= limit) break;
  }
  return out;
}

function words(utterance: string) {
  return utterance.trim().split(/\s+/).filter(Boolean);
}

export function emptySignals(): TurnSignals {
  return {
    explicit_intent: "smalltalk",
    hard_constraints: {},
    soft_signals: {},
    emotional_tone: "neutral",
    confidence_in_reading: "low",
    reacted_to_earlier: { liked: [], disliked: [] },
  };
}

export function lastAssistantShowedPrice(history?: { role: string; text: string }[]) {
  const last = [...(history ?? [])].reverse().find((turn) => turn.role === "assistant");
  return Boolean(last?.text && /(?:₹|rs\.?|inr|total|under\s+\d)/i.test(last.text));
}

function lastUserTexts(history: { role: string; text: string }[] | undefined, limit: number) {
  return (history ?? [])
    .filter((turn) => turn.role === "user")
    .map((turn) => turn.text.trim().toLowerCase())
    .filter(Boolean)
    .slice(-limit);
}

function looksRepeated(utterance: string, history?: { role: string; text: string }[]) {
  const current = utterance.trim().toLowerCase();
  if (current.length < 8) return false;
  return lastUserTexts(history, 3).some((prior) => {
    if (prior === current) return true;
    const a = new Set(prior.split(/\s+/));
    const b = current.split(/\s+/);
    const overlap = b.filter((word) => a.has(word)).length;
    return b.length >= 3 && overlap / b.length >= 0.7;
  });
}

function extractExclusions(text: string) {
  const found: string[] = [];
  const noMatch = Array.from(
    text.matchAll(
      /\b(?:no|not|never|without|skip|avoid|don't want|dont want|hate)\s+(?:any\s+)?([a-z][a-z-]+)/gi
    )
  );
  for (const match of noMatch) {
    const noun = match[1]?.toLowerCase();
  if (noun && (EXCLUDE_NOUNS.includes(noun) || STYLE_WORDS.includes(noun) || noun.length >= 4)) {
      if (!/^(idea|clue|sure|really|too|that|this|it|one|ones)$/.test(noun)) found.push(noun);
    }
  }
  if (/\bnot flashy\b/i.test(text)) found.push("flashy");
  for (const brand of ["nike", "adidas", "puma", "bata", "woodland", "lenovo", "hp", "dell", "asus"]) {
    if (new RegExp(`\\b(?:no|not|never|avoid|hate|don't like|dont like)\\s+${brand}\\b`, "i").test(text)) {
      found.push(brand);
    }
  }
  return unique(found);
}

function extractStyleWords(text: string) {
  const found: string[] = [];
  if (/\bnot flashy\b/i.test(text)) found.push("not flashy");
  if (/\bnot too (loud|bright|festive|much)\b/i.test(text)) {
    found.push(`not too ${text.match(/not too (loud|bright|festive|much)/i)?.[1].toLowerCase()}`);
  }
  for (const word of STYLE_WORDS) {
    if (new RegExp(`\\b${word}\\b`, "i").test(text)) found.push(word);
  }
  return unique(found);
}

function extractUrgency(text: string): string | undefined {
  if (/\bthis weekend\b/i.test(text)) return "this weekend";
  if (/\btonight\b/i.test(text)) return "tonight";
  if (/\b(?:today|by today|same day)\b/i.test(text)) return "today";
  if (/\btomorrow\b/i.test(text)) return "tomorrow";
  if (/\b(?:asap|right now|immediately|hurry)\b/i.test(text)) return "asap";
  const byDay = text.match(/\bby\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);
  if (byDay) return `by ${byDay[1].toLowerCase()}`;
  return undefined;
}

function inferExplicitIntent(utterance: string, text: string): ExplicitIntent {
  if (wantsToStop(utterance) || /\b(cancel|never mind|forget it)\b/i.test(text)) return "cancel";
  if (/\b(this is taking forever|worst|useless|terrible|hate this|so annoying)\b/i.test(text)) {
    return "complaint";
  }
  const classified = classifyIntent(utterance);
  if (classified.type === "confirm_purchase") return "confirm";
  if (classified.type === "compare") return "compare";
  if (classified.type === "shop_follow_up") {
    return words(utterance).length <= 6 ? "refine" : "shop";
  }
  if (classified.type === "pay_now" || classified.type === "first_item" || classified.type === "suit_pick") {
    return "confirm";
  }
  if (classified.type === "shop") return "shop";
  if (
    /\b(just show me|show me something|whatever just pick|stop asking|options already)\b/i.test(text)
  ) {
    return "shop";
  }
  if (looksLikeEnthusiasm(utterance)) return "refine";
  if (
    classified.type === "greeting" ||
    classified.type === "affection" ||
    classified.type === "chat" ||
    classified.type === "history_ask"
  ) {
    return "smalltalk";
  }
  return "smalltalk";
}

function inferTone(utterance: string, text: string, history?: { role: string; text: string }[]): EmotionalTone {
  const short = words(utterance).length <= 4;
  if (
    /\b(omg|omgg+|yess+|perfect|love it|love this|so good|that's the one|thats the one|amazing|gorgeous)\b/i.test(
      text
    ) ||
    looksLikeEnthusiasm(utterance)
  ) {
    return "excited";
  }
  if (
    /\b(just show me|already|stop asking|whatever|idc|just pick|come on|taking forever|hurry up)\b/i.test(
      text
    ) ||
    looksRepeated(utterance, history)
  ) {
    return "frustrated";
  }
  if (/\b(asap|right now|need it now|in a rush|hurry up|hurry)\b/i.test(text)) return "rushed";
  if (short && /\b(quick|quickly|fast|no time)\b/i.test(text)) return "rushed";
  if (
    /\b(i don't know|i dont know|not sure|idk what i want|is this too much|too much\?|help me decide|maybe this is|overwhelmed)\b/i.test(
      text
    )
  ) {
    return "anxious";
  }
  if (
    /\b(none of these|not what i|expected better|meh|these aren't|these arent|don't like any|dont like any)\b/i.test(
      text
    )
  ) {
    return "disappointed";
  }
  if (lastAssistantShowedPrice(history) && /^(hmm+|uh+|um+|maybe|idk|not sure)[\s.!?]*$/i.test(text)) {
    return "anxious";
  }
  return "neutral";
}

function inferReactions(
  text: string,
  recentPicks: SignalPick[] | undefined,
  previous?: ReactedToEarlier
): ReactedToEarlier {
  const liked = [...(previous?.liked ?? [])];
  const disliked = [...(previous?.disliked ?? [])];
  const first = recentPicks?.[0];
  const second = recentPicks?.[1];

  if (/\b(too expensive|too pricey|a bit much|bit steep|that's a lot|thats a lot)\b/i.test(text)) {
    disliked.push("too expensive");
  }
  if (first && /\b(the first one|first one|that first)\b/i.test(text) && /\b(love|like|take|yes)\b/i.test(text)) {
    liked.push(first.id);
  }
  if (first && /\b(not (that|the first)|hate that|skip (that|the first))\b/i.test(text)) {
    disliked.push(first.id);
  }
  if (second && /\b(the second|other one)\b/i.test(text) && /\b(love|like|take|yes)\b/i.test(text)) {
    liked.push(second.id);
  }
  if (/\b(love it|this one|that's perfect|thats perfect|that's the one)\b/i.test(text) && first) {
    liked.push(first.id);
  }
  return { liked: unique(liked, 6), disliked: unique(disliked, 6) };
}

function confidenceFor(input: {
  intent: ExplicitIntent;
  tone: EmotionalTone;
  hard: HardConstraints;
  soft: SoftSignals;
  utterance: string;
}): ReadingConfidence {
  let score = 0;
  if (input.hard.budget_max) score += 2;
  if (input.hard.category) score += 1;
  if (input.hard.exclude?.length) score += 2;
  if (input.soft.occasion) score += 1;
  if (input.soft.style_words?.length) score += 1;
  if (input.tone !== "neutral") score += 1;
  if (input.intent !== "smalltalk") score += 1;
  if (words(input.utterance).length <= 2 && input.tone === "neutral") score = Math.min(score, 1);
  if (score >= 4) return "high";
  if (score >= 2) return "medium";
  return "low";
}

export function extractSignalsHeuristic(utterance: string, context: SignalContext = {}): TurnSignals {
  const text = utterance.toLowerCase();
  const budget = parseBudget(utterance);
  const category = inferCategory(text) || context.constraints?.category;
  const occasion = inferOccasion(text) || context.constraints?.occasion;
  const exclude = extractExclusions(utterance);
  const style_words = extractStyleWords(utterance);
  const urgency = extractUrgency(utterance);
  const explicit_intent = inferExplicitIntent(utterance, text);
  const emotional_tone = inferTone(utterance, text, context.history);
  const hard_constraints: HardConstraints = {
    budget_max: budget?.maxPrice ?? context.constraints?.maxPrice,
    category,
    exclude: exclude.length ? exclude : undefined,
  };
  const soft_signals: SoftSignals = {
    occasion,
    style_words: style_words.length ? style_words : undefined,
    urgency,
  };
  return {
    explicit_intent,
    hard_constraints,
    soft_signals,
    emotional_tone,
    confidence_in_reading: confidenceFor({
      intent: explicit_intent,
      tone: emotional_tone,
      hard: hard_constraints,
      soft: soft_signals,
      utterance,
    }),
    reacted_to_earlier: inferReactions(text, context.recentPicks, context.previous?.reacted_to_earlier),
  };
}

function asIntent(value: unknown): ExplicitIntent | undefined {
  return typeof value === "string" && INTENTS.includes(value as ExplicitIntent)
    ? (value as ExplicitIntent)
    : undefined;
}

function asTone(value: unknown): EmotionalTone | undefined {
  return typeof value === "string" && TONES.includes(value as EmotionalTone)
    ? (value as EmotionalTone)
    : undefined;
}

function asConfidence(value: unknown): ReadingConfidence | undefined {
  return typeof value === "string" && CONFIDENCES.includes(value as ReadingConfidence)
    ? (value as ReadingConfidence)
    : undefined;
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return unique(value.filter((item): item is string => typeof item === "string"));
}

export function parseSignalsJson(raw: string | null | undefined): TurnSignals | undefined {
  if (!raw?.trim()) return undefined;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const nested =
      parsed.signals && typeof parsed.signals === "object"
        ? (parsed.signals as Record<string, unknown>)
        : parsed;
    const hard = (nested.hard_constraints ?? {}) as Record<string, unknown>;
    const soft = (nested.soft_signals ?? {}) as Record<string, unknown>;
    const reacted = (nested.reacted_to_earlier ?? {}) as Record<string, unknown>;
    const budget =
      typeof hard.budget_max === "number" && Number.isFinite(hard.budget_max)
        ? hard.budget_max
        : undefined;
    return {
      explicit_intent: asIntent(nested.explicit_intent) ?? "smalltalk",
      hard_constraints: {
        budget_max: budget,
        category: typeof hard.category === "string" ? hard.category : undefined,
        exclude: asStringList(hard.exclude),
      },
      soft_signals: {
        occasion: typeof soft.occasion === "string" ? soft.occasion : undefined,
        style_words: asStringList(soft.style_words),
        urgency: typeof soft.urgency === "string" ? soft.urgency : undefined,
      },
      emotional_tone: asTone(nested.emotional_tone) ?? "neutral",
      confidence_in_reading: asConfidence(nested.confidence_in_reading) ?? "medium",
      reacted_to_earlier: {
        liked: asStringList(reacted.liked),
        disliked: asStringList(reacted.disliked),
      },
    };
  } catch {
    return undefined;
  }
}

export function mergeSignals(
  previous: TurnSignals | undefined,
  heuristic: TurnSignals,
  llm?: TurnSignals
): TurnSignals {
  const latest = llm ?? heuristic;
  const exclude = unique([
    ...(previous?.hard_constraints.exclude ?? []),
    ...(heuristic.hard_constraints.exclude ?? []),
    ...(llm?.hard_constraints.exclude ?? []),
  ]);
  const style_words = unique([
    ...(previous?.soft_signals.style_words ?? []),
    ...(heuristic.soft_signals.style_words ?? []),
    ...(llm?.soft_signals.style_words ?? []),
  ]);
  return {
    explicit_intent: latest.explicit_intent,
    hard_constraints: {
      budget_max:
        heuristic.hard_constraints.budget_max ??
        llm?.hard_constraints.budget_max ??
        previous?.hard_constraints.budget_max,
      category:
        heuristic.hard_constraints.category ??
        llm?.hard_constraints.category ??
        previous?.hard_constraints.category,
      exclude: exclude.length ? exclude : undefined,
    },
    soft_signals: {
      occasion:
        heuristic.soft_signals.occasion ?? llm?.soft_signals.occasion ?? previous?.soft_signals.occasion,
      style_words: style_words.length ? style_words : undefined,
      urgency: heuristic.soft_signals.urgency ?? llm?.soft_signals.urgency ?? previous?.soft_signals.urgency,
    },
    emotional_tone: latest.emotional_tone,
    confidence_in_reading: llm?.confidence_in_reading ?? heuristic.confidence_in_reading,
    reacted_to_earlier: {
      liked: unique([
        ...(previous?.reacted_to_earlier.liked ?? []),
        ...(heuristic.reacted_to_earlier.liked ?? []),
        ...(llm?.reacted_to_earlier.liked ?? []),
      ], 6),
      disliked: unique([
        ...(previous?.reacted_to_earlier.disliked ?? []),
        ...(heuristic.reacted_to_earlier.disliked ?? []),
        ...(llm?.reacted_to_earlier.disliked ?? []),
      ], 6),
    },
  };
}

export function isPriceHesitant(
  signals: TurnSignals,
  utterance: string,
  history?: { role: string; text: string }[]
) {
  const text = utterance.toLowerCase();
  if (signals.reacted_to_earlier.disliked.includes("too expensive")) return true;
  if (/\b(too expensive|too pricey|a bit much|bit steep|that's a lot|cheaper one|any discount)\b/i.test(text)) {
    return true;
  }
  if (!lastAssistantShowedPrice(history)) return false;
  if (words(utterance).length <= 3 && /^(hmm+|uh+|um+|maybe|idk|ok|okay|\.+)?[\s.!?]*$/i.test(text.trim())) {
    return true;
  }
  return signals.emotional_tone === "anxious" && lastAssistantShowedPrice(history);
}

export function wantsImmediateOptions(signals: TurnSignals) {
  return signals.emotional_tone === "frustrated" || signals.emotional_tone === "rushed";
}

export function behaviorNoteFromSignals(signals: TurnSignals, utterance: string) {
  const bits: string[] = [];
  if (wantsImmediateOptions(signals)) {
    bits.push(
      "Skip clarifying questions. Show best-guess options immediately. Keep the reply under 2 sentences. Do not name their emotion."
    );
  } else if (signals.emotional_tone === "anxious") {
    bits.push(
      "Slow down. Explain 1–2 trade-offs per option. Do not push checkout — ask if they want to keep browsing. Do not name their emotion."
    );
  } else if (signals.emotional_tone === "excited") {
    bits.push(
      "Match the energy briefly. This is not purchase confirmation — still require an explicit confirm before any charge. Do not name their emotion."
    );
  } else if (signals.emotional_tone === "disappointed") {
    bits.push("Don't defend the last set. Offer a different angle or a cheaper option. Do not name their emotion.");
  }
  if (words(utterance).length <= 3) {
    bits.push("Their message is short — reply short. No padded enthusiasm.");
  }
  const excluded = signals.hard_constraints.exclude ?? [];
  if (excluded.length) {
    bits.push(`They ruled out ${excluded.join(", ")}. Reference that specifically, not "your preferences".`);
  }
  const style = signals.soft_signals.style_words ?? [];
  if (style.length) bits.push(`They used these style words: ${style.join(", ")}.`);
  if (signals.soft_signals.occasion) bits.push(`Occasion: ${signals.soft_signals.occasion}.`);
  bits.push(
    "Do not restate their request back to them before acting. Vary phrasing; avoid repeating the same opener. If something is ambiguous but a reasonable default exists, act on the default and let them correct you."
  );
  return bits.join(" ");
}

export function candidateHitsExclusion(haystack: string, exclude: string[]) {
  const blob = haystack.toLowerCase();
  const normalizedExclude = exclude.map(term => {
    const t = term.toLowerCase();
    if (/^am[a-z]*z[a-z]*n[a-z]*$/.test(t)) return "amazon"; // amzon, amazn, amamzona
    if (/^flip[c|k][a-z]*r[a-z]*t$/.test(t)) return "flipkart"; // flipcart, flpkrt, flipkat
    return t;
  });
  return normalizedExclude.some((term) => term.length >= 3 && blob.includes(term));
}
