"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, ThumbsUp, AlertTriangle, Ruler, Info } from "lucide-react";
import type { ReviewSummary } from "@/lib/reviews/summarize-reviews";

export function ReviewSummarySection({ summary }: { summary?: ReviewSummary }) {
  const [isOpen, setIsOpen] = useState(false);

  if (!summary || (summary.pros.length === 0 && summary.complaints.length === 0 && !summary.sizingNote)) {
    return null;
  }

  const isLowConfidence = summary.confidence === "low";

  return (
    <div className="mt-1.5 rounded-lg border border-[#e5e5e5] bg-[#f9f9f9] text-[11px] text-foreground">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        className="flex w-full items-center justify-between px-2.5 py-1.5 font-medium hover:bg-[#f0f0f0] transition-colors rounded-lg"
      >
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Info className="h-3 w-3 text-amber-600" />
          See what reviewers say
        </span>
        {isOpen ? (
          <ChevronUp className="h-3 w-3 text-muted-foreground" />
        ) : (
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        )}
      </button>

      {isOpen && (
        <div className="space-y-1.5 border-t border-[#e5e5e5] px-2.5 py-2">
          {isLowConfidence && (
            <div className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 border border-amber-200">
              Limited reviews available
            </div>
          )}

          {summary.sizingNote && (
            <div className="flex items-start gap-1.5 text-amber-900 bg-amber-50/60 p-1.5 rounded border border-amber-100/60">
              <Ruler className="h-3 w-3 shrink-0 mt-0.5 text-amber-700" />
              <span>
                <strong className="font-semibold">Size & Fit:</strong> {summary.sizingNote}
              </span>
            </div>
          )}

          {summary.pros.length > 0 && (
            <div className="space-y-0.5">
              <span className="font-semibold text-emerald-800 flex items-center gap-1">
                <ThumbsUp className="h-3 w-3" /> Pros
              </span>
              <ul className="list-disc list-inside space-y-0.5 text-muted-foreground pl-1">
                {summary.pros.map((pro, idx) => (
                  <li key={idx} className="leading-4">
                    {pro}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {summary.complaints.length > 0 && (
            <div className="space-y-0.5 pt-0.5">
              <span className="font-semibold text-rose-800 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" /> Watch out for
              </span>
              <ul className="list-disc list-inside space-y-0.5 text-muted-foreground pl-1">
                {summary.complaints.map((con, idx) => (
                  <li key={idx} className="leading-4">
                    {con}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
