"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useProductConversation } from "@/hooks/product-conversation/use-product-conversation";
import { QuestionCard } from "@/components/product-conversation/QuestionCard";
import { Transcript } from "@/components/product-conversation/Transcript";
import { PreferenceSummary } from "@/components/product-conversation/PreferenceSummary";
import { ResultsView } from "@/components/product-conversation/ResultsView";
import { ErrorState, SearchingState } from "@/components/product-conversation/states";
import { saveGuidedSearchHistory } from "@/lib/infrastructure/persistence/guided-search-history";

const EXAMPLES = [
  "I want shoes",
  "Suggest a saree",
  "I need a phone",
  "Find a sofa for a small living room",
  "Suggest a laptop for programming under ₹70,000",
];

type ProductConversationAppProps = {
  /** Rendered inside ChatShell's own header/sidebar chrome — skip this
   * component's standalone header (title + "Back to chat", which would just
   * link back to the same screen) so there's only one header on screen. */
  embedded?: boolean;
  /** Fired right after a completed search is written to the sidebar's history
   * list, so the parent can refresh what it's showing. */
  onHistorySaved?: () => void;
};

export function ProductConversationApp({ embedded = false, onHistorySaved }: ProductConversationAppProps = {}) {
  const convo = useProductConversation();
  const [input, setInput] = useState("");

  const { phase, busy, question, turn, outcome } = convo;

  // Every completed search (results or a genuine no-match) goes into the
  // sidebar's history — keyed by sessionId so re-renders of the same outcome
  // (e.g. reopening "Modify preferences" without a new search) don't duplicate.
  const savedOutcomeId = useRef<string | null>(null);
  useEffect(() => {
    if ((phase !== "results" && phase !== "empty") || !outcome) return;
    if (savedOutcomeId.current === outcome.sessionId) return;
    savedOutcomeId.current = outcome.sessionId;
    saveGuidedSearchHistory(outcome);
    onHistorySaved?.();
  }, [phase, outcome, onHistorySaved]);

  const hasAttributes = turn && Object.keys(turn.attributes).length > 0;
  const currentValue =
    question && typeof turn?.attributes[question.attribute] === "string"
      ? (turn?.attributes[question.attribute] as string)
      : null;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    if (question) {
      void convo.answerCustom(question.attribute, text);
    } else if (convo.sessionId && (phase === "results" || phase === "empty" || phase === "ready")) {
      // Past the interview — treat a typed line as "refine and search again",
      // not "throw everything away and start a new interview".
      void convo.refine(text);
    } else {
      void convo.start(text);
    }
  }

  return (
    <div className={embedded ? "mx-auto flex w-full max-w-2xl flex-1 flex-col px-4" : "mx-auto flex min-h-dvh w-full max-w-2xl flex-col px-4"}>
      {embedded ? null : (
        <header className="flex items-center justify-between py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-foreground" />
            <h1 className="text-base font-semibold text-foreground">Guided product search</h1>
          </div>
          <Link href="/" className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">
            Back to chat
          </Link>
        </header>
      )}

      {phase === "idle" ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 py-10 text-center">
          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-foreground">What are you shopping for?</h2>
            <p className="text-sm text-muted-foreground">
              Tell me roughly what you want. I&apos;ll ask a few quick questions, then search.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => convo.start(example)}
                className="rounded-full border border-[#d4d4d4] bg-white px-3.5 py-1.5 text-sm text-foreground hover:bg-[#f4f4f4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 space-y-4 pb-4">
          <Transcript entries={convo.transcript} busy={phase === "thinking"} />

          {phase === "asking" && question ? (
            <QuestionCard
              question={question}
              disabled={busy}
              currentValue={currentValue}
              onChoice={convo.answerChoice}
              onCustom={convo.answerCustom}
              onNoPreference={convo.answerNoPreference}
              onSearchNow={turn && turn.questionCount > 0 ? convo.searchNow : undefined}
            />
          ) : null}

          {phase === "ready" ? (
            <div className="rounded-2xl border border-[#e5e5e5] bg-white p-4">
              <p className="text-[15px] font-medium text-foreground">
                I have enough to search{turn?.normalizedProductName ? ` for ${turn.normalizedProductName}` : ""}.
              </p>
              <Button type="button" className="mt-3 gap-1.5" onClick={convo.runSearch} disabled={busy}>
                Search now
              </Button>
            </div>
          ) : null}

          {phase === "searching" ? <SearchingState queries={turn?.result.searchQueries ?? []} /> : null}

          {phase === "error" ? (
            <ErrorState message={convo.error ?? "Something went wrong."} onRetry={convo.retry} />
          ) : null}

          {(phase === "results" || phase === "empty") && outcome ? (
            <ResultsView outcome={outcome} onModify={convo.retry} onRetry={convo.runSearch} />
          ) : null}

          {hasAttributes && phase !== "searching" ? (
            <PreferenceSummary
              attributes={turn!.attributes}
              disabled={busy}
              onEdit={convo.editPreference}
              onRestart={convo.restart}
              onAddCustom={convo.sessionId ? convo.refine : undefined}
              title={phase === "results" || phase === "empty" ? "Applied preferences" : "Collected so far"}
            />
          ) : null}
        </div>
      )}

      <form
        onSubmit={onSubmit}
        className="sticky bottom-0 z-10 mt-auto flex items-end gap-2 bg-background py-3"
      >
        <textarea
          rows={1}
          value={input}
          disabled={busy}
          placeholder={
            phase === "idle"
              ? "e.g. I need black running shoes for men, UK size 9, under ₹3,000"
              : question
                ? "Type your own answer…"
                : convo.sessionId && (phase === "results" || phase === "empty" || phase === "ready")
                  ? "Add a detail (e.g. waterproof) and search again…"
                  : "Start a new search…"
          }
          aria-label="Message"
          className="max-h-32 min-h-[44px] flex-1 resize-none rounded-2xl border border-[#d4d4d4] bg-white px-3 py-2.5 text-[15px] leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              onSubmit(e);
            }
          }}
        />
        <Button
          type="submit"
          size="icon"
          className="h-11 w-11 shrink-0 rounded-full"
          disabled={busy || !input.trim()}
          aria-label="Send"
        >
          <ArrowUp className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
