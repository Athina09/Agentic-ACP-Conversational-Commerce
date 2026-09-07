import { NextRequest, NextResponse } from "next/server";
import { completeChat, stripJsonFences, type ChatMessage } from "@/lib/infrastructure/llm/client";
import { serverLlmKey } from "@/lib/infrastructure/llm/keys";

export const runtime = "nodejs";
export const maxDuration = 30;

type Ctx = {
  summary?: string;
  scores?: Record<string, number>;
  foundation?: { name?: string; reasoning?: string } | null;
  jewelry?: { name?: string; reasoning?: string } | null;
  regions?: string[];
};

const SYSTEM = `You are a friendly, practical beauty advisor for an Indian online shopping app.
You are given a rough on-device skin analysis (0-100 concern scores, higher = more of that concern;
hydration higher = better) plus an estimated foundation shade and undertone.
Answer the shopper's question in 2-4 plain sentences — specific, no medical claims, no hedging filler.
Then propose ONE marketplace-style product search (3-6 words, e.g. "peach nude matte lipstick",
"green colour corrector") for what they should shop next. If they asked about a lipstick/blush shade,
name the shade family in "shade".
Reply with ONLY this JSON, no markdown fences:
{"answer": string, "searchQuery": string, "shade": string | null}`;

function contextBlock(ctx: Ctx): string {
  const lines: string[] = [];
  if (ctx.summary) lines.push(`Analysis summary: ${ctx.summary}`);
  if (ctx.scores && Object.keys(ctx.scores).length) {
    lines.push(
      "Scores: " +
        Object.entries(ctx.scores)
          .map(([k, v]) => `${k} ${Math.round(v)}`)
          .join(", ")
    );
  }
  if (ctx.foundation?.name) {
    lines.push(`Foundation shade estimate: ${ctx.foundation.name}${ctx.foundation.reasoning ? ` (${ctx.foundation.reasoning})` : ""}`);
  }
  if (ctx.jewelry?.name) lines.push(`Jewelry suggestion: ${ctx.jewelry.name}`);
  if (ctx.regions?.length) lines.push(`Face regions read: ${ctx.regions.join(", ")}`);
  return lines.join("\n") || "No skin analysis yet — answer from general best practice.";
}

export async function POST(req: NextRequest) {
  // Prefer a Cosmetics-Room-specific key; fall back to the app-wide LLM key.
  const key = process.env.COSMETICS_GEMINI_API_KEY?.trim() || serverLlmKey();
  if (!key) {
    return NextResponse.json(
      { error: "COSMETICS_GEMINI_API_KEY / GEMINI_API_KEY is not set. Add it to .env.local." },
      { status: 500 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { question?: unknown; context?: Ctx };
  const question = typeof body.question === "string" ? body.question.trim().slice(0, 500) : "";
  if (!question) return NextResponse.json({ error: "Ask a question first." }, { status: 400 });

  const messages: ChatMessage[] = [
    { role: "system", content: SYSTEM },
    { role: "user", content: `Skin analysis context:\n${contextBlock(body.context ?? {})}\n\nQuestion: ${question}` },
  ];

  const raw = await completeChat({ apiKey: key, messages, json: true, temperature: 0.6, timeoutMs: 15000 });

  if (!raw) {
    // Gemini unreachable / quota spent — degrade to a keyword search so the
    // shopper still gets products, and say so plainly.
    return NextResponse.json({
      answer:
        "The beauty advisor (Gemini) is unavailable right now — most likely the API quota is spent. Here's a shopping search from your question in the meantime.",
      searchQuery: fallbackQuery(question, body.context ?? {}),
      shade: null,
      degraded: true,
    });
  }

  let parsed: { answer?: string; searchQuery?: string; shade?: string | null } = {};
  try {
    parsed = JSON.parse(stripJsonFences(raw));
  } catch {
    parsed = { answer: raw.trim(), searchQuery: "" };
  }

  return NextResponse.json({
    answer: (parsed.answer || raw).toString().trim(),
    searchQuery: (parsed.searchQuery || "").toString().trim().slice(0, 80),
    shade: parsed.shade ? String(parsed.shade).slice(0, 40) : null,
  });
}

/** No-LLM keyword guess: the beauty noun in the question + shade/undertone context. */
function fallbackQuery(question: string, ctx: Ctx): string {
  const q = question.toLowerCase();
  const noun =
    /\b(lipstick|lip liner|lip gloss|foundation|concealer|blush|bronzer|highlighter|mascara|eyeliner|eyeshadow|kajal|primer|serum|moisturi[sz]er|sunscreen|toner|cleanser|corrector|compact|kumkum|bb cream|cc cream)\b/.exec(
      q
    )?.[1] || "makeup";
  const undertone = /\b(warm|cool|neutral)\b/.exec(
    `${q} ${ctx.foundation?.reasoning ?? ""}`
  )?.[1];
  const tone = ctx.foundation?.name?.toLowerCase();
  return [undertone, tone && noun === "foundation" ? tone : "", noun, undertone ? "undertone" : ""]
    .filter(Boolean)
    .join(" ")
    .trim()
    .slice(0, 80);
}
