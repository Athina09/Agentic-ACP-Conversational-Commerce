/**
 * Cosmetics Room — powered by Perplexity's vision-capable `sonar` model.
 * Verified live against api.perplexity.ai with PERPLEXITY_API_KEY:
 *   - POST /chat/completions with an OpenAI-style `content` array mixing
 *     {type:"text"} and {type:"image_url", image_url:{url:"data:...;base64,..."}}
 *     works and returns real, honest analysis (confirmed it correctly said "no
 *     face visible" for a non-face test image rather than hallucinating scores).
 *
 * Like the Gemini path this replaced, this returns real analysis/recommendations
 * (skin scores, shade + reasoning), not a rendered try-on image — Perplexity's
 * API is a vision-capable chat model, not an image generation/editing service.
 */

const BASE = "https://api.perplexity.ai";
const MODEL = "sonar";

export function perplexityCosmeticsConfigured(): boolean {
  return Boolean(process.env.PERPLEXITY_API_KEY?.trim());
}

export class PerplexityCosmeticsError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "PerplexityCosmeticsError";
    this.status = status;
  }
}

function apiKey(): string {
  const key = process.env.PERPLEXITY_API_KEY?.trim();
  if (!key) throw new PerplexityCosmeticsError("PERPLEXITY_API_KEY is not set.", 500);
  return key;
}

async function fileToDataUrl(file: File | Blob): Promise<string> {
  const buf = Buffer.from(await file.arrayBuffer());
  const mimeType = file instanceof File && file.type ? file.type : "image/jpeg";
  return `data:${mimeType};base64,${buf.toString("base64")}`;
}

type PerplexityResponse = {
  choices?: { message?: { content?: string } }[];
  error?: { message?: string };
};

async function generateJson(prompt: string, imageDataUrl: string): Promise<unknown> {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            { type: "image_url", image_url: { url: imageDataUrl } },
          ],
        },
      ],
    }),
  });

  const body = (await res.json().catch(() => ({}))) as PerplexityResponse;
  if (!res.ok) {
    throw new PerplexityCosmeticsError(body.error?.message || `Perplexity request failed (${res.status}).`, res.status);
  }

  const text = body.choices?.[0]?.message?.content;
  if (!text) throw new PerplexityCosmeticsError("Perplexity returned no content.", 502);

  // sonar usually returns clean JSON for a JSON-only prompt, but strip markdown
  // fences defensively in case it wraps the answer in ```json ... ```.
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new PerplexityCosmeticsError("Perplexity returned non-JSON content.", 502);
  }
}

export type SkinAnalysisResult = {
  scores: Record<string, number>;
  summary: string;
};

const SKIN_PROMPT = `You are a skincare analysis assistant. Look at this photo of a person's face and
estimate scores from 0 (poor) to 100 (excellent) for: wrinkles, spots, texture, redness, hydration, pores.
These are casual visual estimates for a shopping app, not a medical diagnosis. If no face is clearly visible,
still return the JSON shape below with your best-effort scores and say so in the summary.
Respond with ONLY this JSON shape, no markdown fences, no extra text:
{"scores": {"wrinkles": number, "spots": number, "texture": number, "redness": number, "hydration": number, "pores": number}, "summary": "one short friendly sentence"}`;

export async function analyzeSkin(personImage: File | Blob): Promise<SkinAnalysisResult> {
  const imageDataUrl = await fileToDataUrl(personImage);
  const result = (await generateJson(SKIN_PROMPT, imageDataUrl)) as Partial<SkinAnalysisResult>;
  return {
    scores: result.scores ?? {},
    summary: result.summary ?? "",
  };
}

export type ShadeRecommendation = {
  name: string;
  hex?: string;
  reasoning: string;
};

const FOUNDATION_PROMPT = `You are a makeup shopping assistant. Look at this photo of a person's face and
recommend the best-matching foundation shade for their visible skin tone from this list: Fair, Light, Medium,
Tan, Deep. Respond with ONLY this JSON shape, no markdown fences, no extra text:
{"name": "one of Fair/Light/Medium/Tan/Deep", "hex": "#rrggbb approximate skin tone", "reasoning": "one short friendly sentence explaining why"}`;

export async function recommendFoundation(personImage: File | Blob): Promise<ShadeRecommendation> {
  const imageDataUrl = await fileToDataUrl(personImage);
  const result = (await generateJson(FOUNDATION_PROMPT, imageDataUrl)) as Partial<ShadeRecommendation>;
  return {
    name: result.name ?? "Medium",
    hex: result.hex,
    reasoning: result.reasoning ?? "",
  };
}

const JEWELRY_PROMPT = `You are a jewelry shopping assistant. Look at this photo of a person (face, neckline,
skin tone, and any visible personal style cues) and recommend the single best-matching jewelry piece from this
list: Classic necklace, Hoop earrings, Studs, Gold choker. Respond with ONLY this JSON shape, no markdown
fences, no extra text:
{"name": "one of the four options exactly as written", "reasoning": "one short friendly sentence explaining why"}`;

export async function recommendJewelry(personImage: File | Blob): Promise<ShadeRecommendation> {
  const imageDataUrl = await fileToDataUrl(personImage);
  const result = (await generateJson(JEWELRY_PROMPT, imageDataUrl)) as Partial<ShadeRecommendation>;
  return {
    name: result.name ?? "Classic necklace",
    reasoning: result.reasoning ?? "",
  };
}
