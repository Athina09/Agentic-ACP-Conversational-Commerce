import { logger } from "@/lib/infrastructure/logger";

export type ChatMessage = { role: "system" | "user" | "assistant"; content: string };
export type LlmProvider = "gemini" | "grok" | "openai";

function grokModels() {
  const preferred = process.env.GROK_MODEL?.trim() || process.env.XAI_MODEL?.trim();
  return Array.from(
    new Set(
      [preferred, "grok-4.6", "grok-4.5", "grok-4.3"].filter((item): item is string => Boolean(item))
    )
  );
}

function geminiModels() {
  const preferred = process.env.GEMINI_MODEL?.trim();
  return Array.from(
    new Set(
      [preferred, "gemini-2.5-flash", "gemini-flash-latest", "gemini-2.5-pro"].filter(
        (item): item is string => Boolean(item)
      )
    )
  );
}

function grokFastModels() {
  const preferred = process.env.GROK_FAST_MODEL?.trim() || process.env.GROK_MODEL?.trim();
  return Array.from(new Set([preferred, "grok-4.3"].filter((item): item is string => Boolean(item))));
}

function geminiFastModels() {
  // gemini-2.5-flash-lite / gemini-2.0-flash return 404 "no longer available to
  // new users" on current API keys. gemini-2.5-flash is the working default;
  // set GEMINI_FAST_MODEL to opt into a newer lite model when the key has it.
  const preferred = process.env.GEMINI_FAST_MODEL?.trim();
  return Array.from(
    new Set(
      [preferred, "gemini-2.5-flash", "gemini-flash-latest"].filter(
        (item): item is string => Boolean(item)
      )
    )
  );
}

export function llmProvider(apiKey: string): LlmProvider {
  if (apiKey.startsWith("sk-")) return "openai";
  if (apiKey.startsWith("xai-")) return "grok";
  if (apiKey.startsWith("AQ.") || apiKey.startsWith("AIza")) return "gemini";
  return "grok";
}

export function llmEndpoint(apiKey: string) {
  const provider = llmProvider(apiKey);
  if (provider === "gemini") return "https://generativelanguage.googleapis.com/v1beta/models";
  if (provider === "grok") return "https://api.x.ai/v1/chat/completions";
  return "https://api.openai.com/v1/chat/completions";
}

export function llmModels(apiKey: string) {
  const provider = llmProvider(apiKey);
  if (provider === "gemini") return geminiModels();
  if (provider === "grok") return grokModels();
  const preferred = process.env.OPENAI_SHOP_MODEL?.trim();
  return Array.from(
    new Set(
      [preferred, "gpt-4o-mini", "gpt-3.5-turbo"].filter((item): item is string => Boolean(item))
    )
  );
}

export function llmFastModels(apiKey: string) {
  const provider = llmProvider(apiKey);
  if (provider === "gemini") return geminiFastModels();
  if (provider === "grok") return grokFastModels();
  return ["gpt-4o-mini"];
}

export function stripJsonFences(content: string) {
  return content.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
}

function geminiPayload(messages: ChatMessage[], json: boolean, temperature: number) {
  const system = messages
    .filter((item) => item.role === "system")
    .map((item) => item.content.trim())
    .filter(Boolean)
    .join("\n\n");
  const contents: { role: "user" | "model"; parts: { text: string }[] }[] = [];
  for (const item of messages) {
    if (item.role === "system" || !item.content.trim()) continue;
    const role = item.role === "assistant" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last && last.role === role) {
      last.parts[0].text = `${last.parts[0].text}\n${item.content}`;
    } else {
      contents.push({ role, parts: [{ text: item.content }] });
    }
  }
  if (contents[0]?.role === "model") {
    contents.unshift({ role: "user", parts: [{ text: "Hi" }] });
  }
  return {
    ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
    contents,
    generationConfig: {
      temperature,
      ...(json ? { responseMimeType: "application/json" } : {}),
    },
  };
}

function geminiText(data: unknown): string | null {
  const parts = (data as { candidates?: { content?: { parts?: { text?: string }[] } }[] })?.candidates?.[0]
    ?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts.map((part) => part.text ?? "").join("").trim();
  return text || null;
}

async function postGemini(input: {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  json: boolean;
  timeoutMs: number;
  temperature: number;
}): Promise<{ content: string | null; stop: boolean; retryWithoutJson?: boolean; retryLater?: boolean }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${input.model}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": input.apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify(geminiPayload(input.messages, input.json, input.temperature)),
      }
    );
    if (res.status === 401 || res.status === 403) {
      const err = await res.text().catch(() => "");
      logger.warn({ provider: "gemini", model: input.model, status: res.status, error: err.slice(0, 180) }, "LLM request failed");
      return { content: null, stop: true };
    }
    if (res.status === 429) {
      logger.warn({ provider: "gemini", model: input.model, status: 429 }, "LLM rate limited");
      return { content: null, stop: false, retryLater: true };
    }
    if (!res.ok) {
      const err = await res.text().catch(() => "");
      logger.warn({ provider: "gemini", model: input.model, status: res.status, error: err.slice(0, 180) }, "LLM request failed");
      const wantsJsonDrop = input.json && (res.status === 400 || /responseMimeType|json/i.test(err));
      return { content: null, stop: false, retryWithoutJson: wantsJsonDrop };
    }
    return { content: geminiText(await res.json()), stop: false };
  } catch (error) {
    logger.warn({ provider: "gemini", model: input.model, error }, "LLM request failed");
    return { content: null, stop: false };
  } finally {
    clearTimeout(timer);
  }
}

async function postCompletion(input: {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  json?: boolean;
  timeoutMs: number;
  temperature: number;
}): Promise<{ content: string | null; stop: boolean; retryWithoutJson?: boolean; retryLater?: boolean }> {
  if (llmProvider(input.apiKey) === "gemini") {
    return postGemini({
      apiKey: input.apiKey,
      model: input.model,
      messages: input.messages,
      json: Boolean(input.json),
      timeoutMs: input.timeoutMs,
      temperature: input.temperature,
    });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), input.timeoutMs);
  try {
    const res = await fetch(llmEndpoint(input.apiKey), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${input.apiKey}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: input.model,
        temperature: input.temperature,
        ...(input.json ? { response_format: { type: "json_object" } } : {}),
        messages: input.messages,
      }),
    });
    if (res.status === 401 || res.status === 403 || res.status === 429) {
      const err = await res.text().catch(() => "");
      logger.warn({
        provider: llmProvider(input.apiKey),
        model: input.model,
        status: res.status,
        error: err.slice(0, 180),
      }, "LLM request failed");
      return { content: null, stop: true };
    }
    if (!res.ok) {
      const err = await res.text().catch(() => "");
      logger.warn({
        provider: llmProvider(input.apiKey),
        model: input.model,
        status: res.status,
        error: err.slice(0, 180),
      }, "LLM request failed");
      const wantsJsonDrop =
        input.json && (res.status === 400 || /response_format|json_object/i.test(err));
      return { content: null, stop: false, retryWithoutJson: wantsJsonDrop };
    }
    const data = await res.json();
    const content =
      typeof data.choices?.[0]?.message?.content === "string" ? data.choices[0].message.content : null;
    return { content, stop: false };
  } catch (error) {
    logger.warn({ provider: llmProvider(input.apiKey), model: input.model, error }, "LLM request failed");
    return { content: null, stop: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function completeChat(input: {
  apiKey: string;
  messages: ChatMessage[];
  json?: boolean;
  timeoutMs?: number;
  temperature?: number;
  fast?: boolean;
  maxModels?: number;
}): Promise<string | null> {
  const timeoutMs = input.timeoutMs ?? (input.fast ? 4500 : 12000);
  const temperature = input.temperature ?? 0.7;
  const models = (input.fast ? llmFastModels(input.apiKey) : llmModels(input.apiKey)).slice(
    0,
    input.maxModels ?? (input.fast ? 1 : 2)
  );
  let json = Boolean(input.json);
  for (const model of models) {
    const result = await postCompletion({
      apiKey: input.apiKey,
      model,
      messages: input.messages,
      json,
      timeoutMs,
      temperature,
    });
    if (result.content) return result.content;
    if (result.retryLater) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const retry = await postCompletion({
        apiKey: input.apiKey,
        model,
        messages: input.messages,
        json,
        timeoutMs,
        temperature,
      });
      if (retry.content) return retry.content;
      continue;
    }
    if (result.retryWithoutJson && json) {
      json = false;
      const retry = await postCompletion({
        apiKey: input.apiKey,
        model,
        messages: input.messages,
        json: false,
        timeoutMs,
        temperature,
      });
      if (retry.content) return retry.content;
      if (retry.stop) return null;
      continue;
    }
    if (result.stop) return null;
  }
  return null;
}
