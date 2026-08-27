"use client";

import { highlightJson } from "@/lib/infrastructure/protocol/json-highlight";

const TOKEN_CLASS: Record<string, string> = {
  key: "text-sky-300",
  string: "text-emerald-300",
  number: "text-amber-300",
  boolean: "text-violet-300",
  null: "text-zinc-500",
  punct: "text-zinc-500",
  plain: "text-zinc-400",
};

export function JsonBlock({ value }: { value: unknown }) {
  const tokens = highlightJson(value);
  return (
    <pre className="max-h-52 overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed">
      {tokens.map((token, index) => (
        <span key={`${token.type}-${index}`} className={TOKEN_CLASS[token.type] ?? TOKEN_CLASS.plain}>
          {token.text}
        </span>
      ))}
    </pre>
  );
}
