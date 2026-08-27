"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ProtocolTraceEvent, ProtocolTraceInput } from "@/lib/infrastructure/protocol/trace";
import { makeTraceEvent } from "@/lib/infrastructure/protocol/trace";

const LOCAL_EVENT = "acp-protocol-trace";
const MAX_EVENTS = 120;

function appendUnique(list: ProtocolTraceEvent[], event: ProtocolTraceEvent) {
  if (list.some((row) => row.id === event.id)) return list;
  const next = [...list, event];
  return next.length > MAX_EVENTS ? next.slice(next.length - MAX_EVENTS) : next;
}

export function publishProtocolTrace(input: ProtocolTraceInput) {
  const event = makeTraceEvent(input);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(LOCAL_EVENT, { detail: event }));
  }
  void fetch("/api/protocol/trace", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(event),
    keepalive: true,
  }).catch(() => {
    /* trace is observational */
  });
  return event;
}

export function pingUcpManifest() {
  void fetch("/.well-known/ucp", { cache: "no-store" }).catch(() => {
    /* demo probe */
  });
}

export function useProtocolTrace() {
  const [events, setEvents] = useState<ProtocolTraceEvent[]>([]);
  const [live, setLive] = useState(false);
  const [open, setOpen] = useState(false);
  const sourceRef = useRef<EventSource | null>(null);

  useEffect(() => {
    if (window.matchMedia("(min-width: 1280px)").matches) setOpen(true);
  }, []);

  useEffect(() => {
    const onLocal = (event: Event) => {
      const detail = (event as CustomEvent<ProtocolTraceEvent>).detail;
      if (!detail?.id) return;
      setEvents((list) => appendUnique(list, detail));
    };
    window.addEventListener(LOCAL_EVENT, onLocal);

    const source = new EventSource("/api/protocol/trace");
    sourceRef.current = source;
    source.onmessage = (message) => {
      try {
        const parsed = JSON.parse(message.data) as ProtocolTraceEvent;
        if (parsed?.id) setEvents((list) => appendUnique(list, parsed));
      } catch {
        /* ignore malformed frames */
      }
    };
    source.onopen = () => setLive(true);
    source.onerror = () => setLive(false);

    return () => {
      window.removeEventListener(LOCAL_EVENT, onLocal);
      source.close();
      sourceRef.current = null;
    };
  }, []);

  const clear = useCallback(() => {
    setEvents([]);
    void fetch("/api/protocol/trace", { method: "DELETE" }).catch(() => {
      /* ignore */
    });
  }, []);

  return { events, live, open, setOpen, clear };
}
