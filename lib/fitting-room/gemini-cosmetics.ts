/**
 * Cosmetics Room — powered by the Gemini API's vision + text capability, not
 * a dedicated AR try-on service. Verified live against this project's
 * GEMINI_API_KEY:
 *   - gemini-2.5-flash:generateContent with an inline image + text prompt
 *     works for analysis (confirmed throughout this app's chat feature).
 *   - Image *generation/editing* models (gemini-2.5-flash-image and friends)
 *     return a hard RESOURCE_EXHAUSTED with quota limit 0 on the free tier —
 *     not rate-limited, genuinely unavailable on this plan. So this client
 *     does NOT attempt to render foundation/jewelry onto the photo; instead
 *     it returns a real skin-condition score and a real shade/style
 *     recommendation with reasoning, both from actual model output.
 */

const MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
const BASE = "https://generativelanguage.googleapis.com/v1beta";

export function geminiCosmeticsConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

export class GeminiCosmeticsError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "GeminiCosmeticsError";
    this.status = status;
  }
}

function apiKey(): string {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) throw new GeminiCosmeticsError("GEMINI_API_KEY is not set.", 500);
  return key;
}

async function fileToBase64(file: File | Blob): Promise<{ data: string; mimeType: string }> {
  const buf = Buffer.from(await file.arrayBuffer());
  const mimeType = file instanceof File && file.type ? file.type : "image/jpeg";
  return { data: buf.toString("base64"), mimeType };
}

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
  error?: { message?: string; status?: string };
};

async function generateJson(prompt: string, image: { data: string; mimeType: string }): Promise<unknown> {
  const res = await fetch(`${BASE}/models/${MODEL}:generateContent?key=${apiKey()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: image.mimeType, data: image.data } },
          ],
        },
      ],
      generationConfig: { responseMimeType: "application/json" },
    }),
  });

  const body = (await res.json().catch(() => ({}))) as GeminiResponse;
  if (!res.ok) {
    throw new GeminiCosmeticsError(body.error?.message || `Gemini request failed (${res.status}).`, res.status);
  }

  const text = body.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new GeminiCosmeticsError("Gemini returned no content.", 502);

  try {
    return JSON.parse(text);
  } catch {
    throw new GeminiCosmeticsError("Gemini returned non-JSON content.", 502);
  }
}

export type SkinAnalysisResult = {
  scores: Record<string, number>;
  summary: string;
};

const SKIN_PROMPT = `You are a skincare analysis assistant. Look at this photo of a person's face and
estimate scores from 0 (poor) to 100 (excellent) for: wrinkles, spots, texture, redness, hydration, pores.
These are casual visual estimates for a shopping app, not a medical diagnosis — say so implicitly by keeping
the summary friendly and non-clinical. Respond with ONLY this JSON shape, no markdown fences:
{"scores": {"wrinkles": number, "spots": number, "texture": number, "redness": number, "hydration": number, "pores": number}, "summary": "one short friendly sentence"}`;

export async function analyzeSkin(personImage: File | Blob): Promise<SkinAnalysisResult> {
  const image = await fileToBase64(personImage);
  const result = (await generateJson(SKIN_PROMPT, image)) as Partial<SkinAnalysisResult>;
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
Tan, Deep. Respond with ONLY this JSON shape, no markdown fences:
{"name": "one of Fair/Light/Medium/Tan/Deep", "hex": "#rrggbb approximate skin tone", "reasoning": "one short friendly sentence explaining why"}`;

export async function recommendFoundation(personImage: File | Blob): Promise<ShadeRecommendation> {
  const image = await fileToBase64(personImage);
  const result = (await generateJson(FOUNDATION_PROMPT, image)) as Partial<ShadeRecommendation>;
  return {
    name: result.name ?? "Medium",
    hex: result.hex,
    reasoning: result.reasoning ?? "",
  };
}

const JEWELRY_PROMPT = `You are a jewelry shopping assistant. Look at this photo of a person (face, neckline,
skin tone, and any visible personal style cues) and recommend the single best-matching jewelry piece from this
list: Classic necklace, Hoop earrings, Studs, Gold choker. Respond with ONLY this JSON shape, no markdown fences:
{"name": "one of the four options exactly as written", "reasoning": "one short friendly sentence explaining why"}`;

export async function recommendJewelry(personImage: File | Blob): Promise<ShadeRecommendation> {
  const image = await fileToBase64(personImage);
  const result = (await generateJson(JEWELRY_PROMPT, image)) as Partial<ShadeRecommendation>;
  return {
    name: result.name ?? "Classic necklace",
    reasoning: result.reasoning ?? "",
  };
}
