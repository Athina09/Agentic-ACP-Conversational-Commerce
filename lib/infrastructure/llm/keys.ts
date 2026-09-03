const GEMINI_KEY = "acp-gemini-key";
const GROK_KEY = "acp-grok-key";
const LEGACY_KEY = "acp-openai-key";

function looksLikeLlmKey(value: string) {
  return (
    value.startsWith("AQ.") ||
    value.startsWith("AIza") ||
    value.startsWith("xai-") ||
    (!value.startsWith("sk-") && value.length > 20)
  );
}

export function loadClientApiKey() {
  if (typeof window === "undefined") return "";
  try {
    const gemini = window.localStorage.getItem(GEMINI_KEY)?.trim() ?? "";
    if (gemini) return gemini;
    const grok = window.localStorage.getItem(GROK_KEY)?.trim() ?? "";
    if (grok) return grok;
    const legacy = window.localStorage.getItem(LEGACY_KEY)?.trim() ?? "";
    return looksLikeLlmKey(legacy) ? legacy : "";
  } catch {
    return "";
  }
}

export function saveClientApiKey(value: string) {
  if (typeof window === "undefined") return;
  const next = value.trim();
  try {
    if (!next) {
      window.localStorage.removeItem(GEMINI_KEY);
      window.localStorage.removeItem(GROK_KEY);
      return;
    }
    window.localStorage.setItem(GEMINI_KEY, next);
  } catch {
    /* ignore quota */
  }
}

export function openaiHeaders(extra?: HeadersInit): HeadersInit {
  const key = loadClientApiKey();
  return {
    "Content-Type": "application/json",
    ...(key
      ? { "x-gemini-key": key, "x-grok-key": key, "x-openai-key": key }
      : {}),
    ...extra,
  };
}

export function serverLlmKey(): string | undefined {
  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.GROK_API_KEY?.trim() ||
    process.env.XAI_API_KEY?.trim()
  );
}

export function hasServerLlmKey() {
  return Boolean(
    process.env.GEMINI_API_KEY?.trim() ||
      process.env.GOOGLE_API_KEY?.trim() ||
      process.env.XAI_API_KEY?.trim() ||
      process.env.GROK_API_KEY?.trim() ||
      process.env.OPENAI_API_KEY?.trim()
  );
}

export function resolveApiKey(headerKey?: string | null) {
  const fromHeader = headerKey?.trim();
  if (fromHeader && looksLikeLlmKey(fromHeader)) return fromHeader;
  if (fromHeader?.startsWith("sk-")) return fromHeader;
  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_API_KEY?.trim() ||
    process.env.XAI_API_KEY?.trim() ||
    process.env.GROK_API_KEY?.trim() ||
    process.env.OPENAI_API_KEY?.trim() ||
    ""
  );
}

export function apiKeyFromRequest(headers: Headers) {
  return resolveApiKey(
    headers.get("x-gemini-key") || headers.get("x-grok-key") || headers.get("x-openai-key")
  );
}
