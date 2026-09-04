/**
 * Language & Code-Mixed detection heuristics.
 * Identifies if a message contains non-Latin Indic scripts or common Hinglish / Tanglish markers.
 * Used to route complex multilingual input to Gemini API while keeping plain English free & fast.
 */

export const INDIC_SCRIPT_REGEX =
  /[\u0900-\u097F\u0B80-\u0BFF\u0980-\u09FF\u0C00-\u0C7F\u0C80-\u0CFF\u0D00-\u0D7F\u0A80-\u0AFF\u0A00-\u0A7F]/;

export const HINGLISH_MARKERS = new Set([
  "chahiye",
  "chahie",
  "chahiye?",
  "bhai",
  "yaar",
  "yar",
  "thoda",
  "thodi",
  "thode",
  "wala",
  "wali",
  "wale",
  "sasta",
  "sasti",
  "saste",
  "mehenga",
  "mehangi",
  "sunder",
  "sundar",
  "liye",
  "karo",
  "dikhao",
  "dikhaye",
  "dikhado",
  "dedo",
  "dena",
  "accha",
  "acha",
  "achha",
  "badiya",
  "badhiya",
  "khareedna",
  "kapde",
  "joota",
  "joote",
  "shaadi",
  "shadi",
  "dukaan",
  "mangta",
  "hoga",
  "hogi",
  "hoge",
  "mujhe",
  "kya",
  "hai",
]);

export const TANGLISH_MARKERS = new Set([
  "kulla",
  "irukka",
  "irukku",
  "vendum",
  "venum",
  "parunga",
  "paarunga",
  "kudunge",
  "kudunga",
  "illai",
  "nalla",
  "nallaa",
  "pudusu",
  "kaatunga",
  "kaattu",
  "onnu",
  "rendu",
  "pathu",
  "venam",
  "edhavadhu",
  "ethavathu",
  "thanga",
  "thangam",
]);

/**
 * Returns true if the message requires Gemini LLM intent extraction due to:
 * - Indic Unicode scripts (Devanagari, Tamil, etc.)
 * - Hinglish or Tanglish code-mixed marker words
 */
export function detectNeedsLLM(message: string): boolean {
  if (!message || typeof message !== "string") return false;
  const text = message.trim();
  if (!text) return false;

  // 1. Non-Latin Indic script detection
  if (INDIC_SCRIPT_REGEX.test(text)) {
    return true;
  }

  // 2. Tokenize and check against code-mixed marker sets
  const tokens = text.toLowerCase().split(/[^\w]+/).filter(Boolean);
  for (const token of tokens) {
    if (HINGLISH_MARKERS.has(token) || TANGLISH_MARKERS.has(token)) {
      return true;
    }
  }

  return false;
}
