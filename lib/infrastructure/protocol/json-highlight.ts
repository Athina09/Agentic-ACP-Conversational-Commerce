export type JsonToken = {
  type: "key" | "string" | "number" | "boolean" | "null" | "punct" | "plain";
  text: string;
};

const TOKEN_RE =
  /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\btrue\b|\bfalse\b|\bnull\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;

export function highlightJson(value: unknown): JsonToken[] {
  let source = "";
  try {
    source = JSON.stringify(value, null, 2) ?? "null";
  } catch {
    source = String(value);
  }

  const tokens: JsonToken[] = [];
  let last = 0;
  for (const match of Array.from(source.matchAll(TOKEN_RE))) {
    const text = match[0];
    const index = match.index ?? 0;
    if (index > last) {
      tokens.push({ type: "plain", text: source.slice(last, index) });
    }
    if (text.endsWith(":")) {
      tokens.push({ type: "key", text });
    } else if (text.startsWith('"')) {
      tokens.push({ type: "string", text });
    } else if (text === "true" || text === "false") {
      tokens.push({ type: "boolean", text });
    } else if (text === "null") {
      tokens.push({ type: "null", text });
    } else {
      tokens.push({ type: "number", text });
    }
    last = index + text.length;
  }
  if (last < source.length) {
    tokens.push({ type: "plain", text: source.slice(last) });
  }
  return tokens;
}
