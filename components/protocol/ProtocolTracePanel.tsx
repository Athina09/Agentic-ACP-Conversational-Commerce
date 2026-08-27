"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Maximize2, Minus, Trash2, X } from "lucide-react";
import { JsonBlock } from "@/components/protocol/JsonBlock";
import { latestProtocolPhase, PROTOCOL_PHASES } from "@/lib/infrastructure/protocol/phase";
import type { ProtocolPhase, ProtocolTraceEvent } from "@/lib/infrastructure/protocol/trace";

export type TraceLayout = "normal" | "minimized" | "expanded";

type ProtocolTracePanelProps = {
  events: ProtocolTraceEvent[];
  layout: TraceLayout;
  onLayoutChange: (layout: TraceLayout) => void;
  onClose: () => void;
  onClear: () => void;
};

function clock(ts: number) {
  const date = new Date(ts);
  return date.toLocaleTimeString("en-IN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function verb(event: ProtocolTraceEvent) {
  if (event.method && event.path) return `${event.method} ${event.path}`;
  if (event.method) return event.method;
  return event.kind === "state" ? "STATE" : event.channel.toUpperCase();
}

function PhaseRail({ current }: { current: ProtocolPhase }) {
  const active = current === "IDLE" ? -1 : PROTOCOL_PHASES.indexOf(current);
  return (
    <div className="flex flex-wrap items-center gap-1 px-3 py-2">
      {PROTOCOL_PHASES.map((phase, index) => {
        const on = index <= active;
        const now = phase === current;
        return (
          <span key={phase} className="flex items-center gap-1">
            {index > 0 ? <span className="text-[10px] text-zinc-600">→</span> : null}
            <span
              className={`rounded px-1.5 py-0.5 font-mono text-[9px] tracking-wide ${
                now ? "bg-zinc-700 text-zinc-100" : on ? "text-zinc-300" : "text-zinc-600"
              }`}
            >
              {phase}
            </span>
          </span>
        );
      })}
    </div>
  );
}

function ChromeButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="flex h-7 w-7 items-center justify-center rounded text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function ProtocolTracePanel({
  events,
  layout,
  onLayoutChange,
  onClose,
  onClear,
}: ProtocolTracePanelProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const phase = latestProtocolPhase(events);
  const minimized = layout === "minimized";
  const expanded = layout === "expanded";

  useEffect(() => {
    const node = scroller.current;
    if (!node || minimized) return;
    node.scrollTop = node.scrollHeight;
  }, [events, minimized]);

  return (
    <aside className="flex h-full min-h-0 w-full flex-col border-l border-zinc-800 bg-[#0b0d10] font-[family-name:var(--font-geist-mono)] text-zinc-200">
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800 px-2 py-1.5">
        <div className="flex min-w-0 items-center gap-1">
          <ChromeButton label="Close protocol trace" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
          </ChromeButton>
          <ChromeButton
            label="Minimise protocol trace"
            onClick={() => onLayoutChange(minimized ? "normal" : "minimized")}
          >
            <Minus className="h-3.5 w-3.5" />
          </ChromeButton>
          <ChromeButton
            label={expanded ? "Restore protocol trace" : "Extend protocol trace"}
            onClick={() => onLayoutChange(expanded ? "normal" : "expanded")}
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </ChromeButton>
          <button
            type="button"
            className="min-w-0 truncate px-1 text-left font-mono text-[11px] font-medium tracking-wide text-zinc-100"
            onClick={() => minimized && onLayoutChange("normal")}
          >
            PROTOCOL TRACE
          </button>
        </div>
        {minimized ? null : (
          <ChromeButton label="Clear protocol log" onClick={onClear}>
            <Trash2 className="h-3.5 w-3.5" />
          </ChromeButton>
        )}
      </header>
      {minimized ? null : (
        <>
          <PhaseRail current={phase} />
          <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {events.length === 0 ? (
              <p className="px-2 py-6 font-mono text-[11px] leading-relaxed text-zinc-500">
                Waiting for protocol traffic. Shop, compare across sources, or start checkout — raw JSON
                streams here as it happens.
              </p>
            ) : (
              events.map((event) => (
                <article
                  key={event.id}
                  className="mb-2 rounded-md border border-zinc-800/80 bg-zinc-900/40 px-2.5 py-2"
                >
                  <div className="mb-1 flex items-baseline justify-between gap-2 font-mono text-[10px]">
                    <span className="truncate text-sky-400">{verb(event)}</span>
                    <span className="shrink-0 text-zinc-600">{clock(event.ts)}</span>
                  </div>
                  <p className="mb-1.5 font-mono text-[11px] text-zinc-200">{event.label}</p>
                  {event.status ? (
                    <p className="mb-1 font-mono text-[10px] text-zinc-500">
                      {event.direction === "response" ? "←" : "→"} {event.status}
                    </p>
                  ) : null}
                  <JsonBlock value={event.payload} />
                </article>
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}
