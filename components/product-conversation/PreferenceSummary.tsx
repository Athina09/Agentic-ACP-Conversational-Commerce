"use client";

import { useState } from "react";
import { Pencil, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NO_PREFERENCE } from "@/lib/domain/product-conversation/types";
import type { BudgetValue } from "@/lib/domain/product-conversation/types";
import { attributeLabel } from "@/lib/domain/product-conversation/category-schemas";

function displayValue(key: string, value: unknown): string {
  if (key === "budget" && value && typeof value === "object") {
    const b = value as BudgetValue;
    const hasMax = b.max > 0 && b.max < Number.MAX_SAFE_INTEGER;
    if (b.min > 0 && hasMax) return `${b.currency} ${b.min}–${b.max}`;
    if (hasMax) return `under ${b.currency} ${b.max}`;
    if (b.min > 0) return `above ${b.currency} ${b.min}`;
    return "any budget";
  }
  return typeof value === "string" ? value : String(value ?? "");
}

type Props = {
  attributes: Record<string, unknown>;
  disabled?: boolean;
  onEdit: (attribute: string, value: unknown) => void;
  onRestart: () => void;
  title?: string;
};

export function PreferenceSummary({ attributes, disabled, onEdit, onRestart, title = "Your preferences" }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  const entries = Object.entries(attributes).filter(([, v]) => v != null && v !== "");
  if (entries.length === 0) return null;

  return (
    <section aria-label={title} className="rounded-2xl border border-[#e5e5e5] bg-[#fafafa] p-3.5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
        <button
          type="button"
          disabled={disabled}
          onClick={onRestart}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          <RotateCcw className="h-3 w-3" />
          Start over
        </button>
      </div>

      <ul className="mt-2.5 flex flex-wrap gap-2">
        {entries.map(([key, value]) => (
          <li key={key}>
            {editing === key ? (
              <form
                className="flex items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (draft.trim()) onEdit(key, draft.trim());
                  setEditing(null);
                }}
              >
                <Input
                  autoFocus
                  value={draft}
                  aria-label={`New value for ${attributeLabel(key)}`}
                  className="h-7 w-40 text-xs"
                  maxLength={80}
                  onChange={(e) => setDraft(e.target.value)}
                />
                <Button type="submit" size="sm" className="h-7 px-2 text-xs">
                  Save
                </Button>
                <button
                  type="button"
                  aria-label="Cancel edit"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => setEditing(null)}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </form>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e0e0e0] bg-white px-2.5 py-1 text-xs text-foreground">
                <span className="text-muted-foreground">{attributeLabel(key)}:</span>
                <span className="font-medium">{displayValue(key, value)}</span>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Change ${attributeLabel(key)}`}
                  className="text-muted-foreground hover:text-foreground disabled:opacity-50"
                  onClick={() => {
                    setEditing(key);
                    setDraft(key === "budget" ? "" : displayValue(key, value));
                  }}
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  aria-label={`Remove ${attributeLabel(key)} preference`}
                  className="text-muted-foreground hover:text-destructive disabled:opacity-50"
                  onClick={() => onEdit(key, NO_PREFERENCE)}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
