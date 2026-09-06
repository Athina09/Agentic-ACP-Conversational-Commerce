"use client";

import { useEffect, useRef, useState } from "react";
import { Check, CornerDownLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AttributeQuestion } from "@/lib/domain/product-conversation/types";

type QuestionCardProps = {
  question: AttributeQuestion;
  disabled?: boolean;
  /** The value already chosen for this attribute, when re-opening to change it. */
  currentValue?: string | null;
  onChoice: (attribute: string, value: string, label: string) => void;
  onCustom: (attribute: string, text: string) => void;
  onNoPreference: (attribute: string) => void;
  onSearchNow?: () => void;
};

export function QuestionCard({
  question,
  disabled = false,
  currentValue,
  onChoice,
  onCustom,
  onNoPreference,
  onSearchNow,
}: QuestionCardProps) {
  const [showCustom, setShowCustom] = useState(false);
  const [custom, setCustom] = useState("");
  const customRef = useRef<HTMLInputElement>(null);
  const firstChipRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setShowCustom(false);
    setCustom("");
    // Move focus to the question's first actionable control for keyboard users.
    const t = setTimeout(() => firstChipRef.current?.focus(), 40);
    return () => clearTimeout(t);
  }, [question.attribute]);

  useEffect(() => {
    if (showCustom) customRef.current?.focus();
  }, [showCustom]);

  function submitCustom() {
    const value = custom.trim();
    if (!value) return;
    onCustom(question.attribute, value);
  }

  return (
    <section
      aria-label={question.text}
      className="rounded-2xl border border-[#e5e5e5] bg-white p-4"
    >
      <p className="text-[15px] font-medium leading-6 text-foreground">{question.text}</p>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={`Answers for ${question.text}`}>
        {question.choices.map((choice, index) => {
          const selected = currentValue != null && currentValue === choice.value;
          return (
            <button
              key={choice.value}
              ref={index === 0 ? firstChipRef : undefined}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              onClick={() => onChoice(question.attribute, choice.value, choice.label)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-50",
                selected
                  ? "border-foreground bg-foreground font-medium text-background"
                  : "border-[#d4d4d4] bg-white text-foreground hover:bg-[#f4f4f4]"
              )}
            >
              {selected ? <Check className="h-3.5 w-3.5" aria-hidden /> : null}
              {choice.label}
            </button>
          );
        })}

        {question.allowNoPreference ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onNoPreference(question.attribute)}
            className="inline-flex items-center rounded-full border border-dashed border-[#c4c4c4] px-3.5 py-1.5 text-sm text-muted-foreground hover:bg-[#f4f4f4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-50"
          >
            No preference
          </button>
        ) : null}

        {question.allowCustomAnswer ? (
          <button
            type="button"
            disabled={disabled}
            aria-expanded={showCustom}
            onClick={() => setShowCustom((v) => !v)}
            className={cn(
              "inline-flex items-center rounded-full border px-3.5 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:opacity-50",
              showCustom
                ? "border-foreground bg-[#f4f4f4] font-medium text-foreground"
                : "border-[#d4d4d4] bg-white text-foreground hover:bg-[#f4f4f4]"
            )}
          >
            Other…
          </button>
        ) : null}
      </div>

      {showCustom ? (
        <form
          className="mt-3 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            submitCustom();
          }}
        >
          <Input
            ref={customRef}
            value={custom}
            disabled={disabled}
            aria-label={`Type your own answer for ${question.text}`}
            placeholder="Type your answer"
            maxLength={80}
            onChange={(e) => setCustom(e.target.value)}
          />
          <Button type="submit" size="sm" disabled={disabled || !custom.trim()} className="gap-1.5">
            <CornerDownLeft className="h-3.5 w-3.5" />
            Add
          </Button>
        </form>
      ) : null}

      {onSearchNow ? (
        <div className="mt-3 border-t border-[#eee] pt-3">
          <button
            type="button"
            disabled={disabled}
            onClick={onSearchNow}
            className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:opacity-50"
          >
            Skip the rest — search now
          </button>
        </div>
      ) : null}
    </section>
  );
}
