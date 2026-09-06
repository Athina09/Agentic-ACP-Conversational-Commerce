"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NO_PREFERENCE, SEARCH_NOW } from "@/lib/domain/product-conversation/types";
import type { AttributeQuestion } from "@/lib/domain/product-conversation/types";
import {
  answerConversationRequest,
  deleteConversationRequest,
  patchPreferencesRequest,
  refineConversationRequest,
  searchConversationRequest,
  startConversationRequest,
  type ConversationSearchResponse,
  type ConversationTurn,
} from "@/lib/infrastructure/http/product-conversation";

export type Phase =
  | "idle"
  | "thinking"
  | "asking"
  | "ready"
  | "searching"
  | "results"
  | "empty"
  | "error";

export type TranscriptEntry = {
  id: string;
  role: "user" | "assistant";
  text: string;
};

const SESSION_KEY = "acp-product-conversation-session";
const TRACE_KEY = "acp-product-conversation-trace";

let counter = 0;
const nextId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(counter += 1)}`;

function readStoredSession(): string | null {
  try {
    return window.sessionStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

function storeSession(id: string | null) {
  try {
    if (id) window.sessionStorage.setItem(SESSION_KEY, id);
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore private mode / quota */
  }
}

/** Everything needed to redraw the conversation trace + last result after a reload. */
type PersistedTrace = {
  sessionId: string | null;
  phase: Phase;
  transcript: TranscriptEntry[];
  question: AttributeQuestion | null;
  turn: ConversationTurn | null;
  outcome: ConversationSearchResponse | null;
};

function readStoredTrace(): PersistedTrace | null {
  try {
    const raw = window.sessionStorage.getItem(TRACE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistedTrace;
    if (!parsed || !Array.isArray(parsed.transcript) || parsed.transcript.length === 0) return null;
    // Never resume mid-flight — settle on the last stable screen.
    if (parsed.phase === "thinking" || parsed.phase === "searching") {
      parsed.phase = parsed.outcome
        ? parsed.outcome.products.length > 0
          ? "results"
          : "empty"
        : parsed.turn
          ? "ready"
          : "idle";
    }
    return parsed;
  } catch {
    return null;
  }
}

function storeTrace(trace: PersistedTrace | null) {
  try {
    if (trace && trace.transcript.length > 0) {
      window.sessionStorage.setItem(TRACE_KEY, JSON.stringify(trace));
    } else {
      window.sessionStorage.removeItem(TRACE_KEY);
    }
  } catch {
    /* ignore private mode / quota */
  }
}

export function useProductConversation() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [question, setQuestion] = useState<AttributeQuestion | null>(null);
  const [turn, setTurn] = useState<ConversationTurn | null>(null);
  const [outcome, setOutcome] = useState<ConversationSearchResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const lastActionRef = useRef<null | (() => void | Promise<void>)>(null);
  const sessionIdRef = useRef<string | null>(null);

  const say = useCallback((role: "user" | "assistant", text: string) => {
    if (!text) return;
    setTranscript((prev) => [...prev, { id: nextId(role), role, text }]);
  }, []);

  const applyTurn = useCallback(
    (data: ConversationTurn, opts?: { silent?: boolean }) => {
      sessionIdRef.current = data.sessionId;
      storeSession(data.sessionId);
      setTurn(data);
      if (data.resetFromNewProduct && !opts?.silent) {
        say("assistant", "Got it — let's look at that instead.");
      }
      if (data.result.nextQuestion) {
        setQuestion(data.result.nextQuestion);
        if (!opts?.silent) say("assistant", data.result.nextQuestion.text);
        setPhase("asking");
      } else if (data.result.readyToSearch) {
        setQuestion(null);
        setPhase("ready");
      } else {
        setQuestion(null);
        setPhase("ready");
      }
    },
    [say]
  );

  const fail = useCallback((err: unknown) => {
    setError(err instanceof Error ? err.message : "Something went wrong.");
    setPhase("error");
  }, []);

  const cancelInFlight = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const start = useCallback(
    async (query: string) => {
      const text = query.trim();
      if (!text) return;
      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;
      setError(null);
      setOutcome(null);
      setTranscript([{ id: nextId("user"), role: "user", text }]);
      setPhase("thinking");
      lastActionRef.current = () => start(query);
      try {
        const data = await startConversationRequest({ query: text }, controller.signal);
        applyTurn(data);
      } catch (err) {
        fail(err);
      } finally {
        abortRef.current = null;
      }
    },
    [applyTurn, cancelInFlight, fail]
  );

  const submitAnswer = useCallback(
    async (attribute: string, value: unknown, displayLabel: string) => {
      const sessionId = sessionIdRef.current;
      if (!sessionId) return;
      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;
      setError(null);
      if (displayLabel) say("user", displayLabel);
      setQuestion(null);
      setPhase("thinking");
      lastActionRef.current = () => submitAnswer(attribute, value, "");
      try {
        const data = await answerConversationRequest(sessionId, { attribute, value }, controller.signal);
        if (data.correction) say("assistant", "Updated that.");
        applyTurn(data);
      } catch (err) {
        fail(err);
      } finally {
        abortRef.current = null;
      }
    },
    [applyTurn, cancelInFlight, fail, say]
  );

  const answerChoice = useCallback(
    (attribute: string, value: string, label: string) => submitAnswer(attribute, value, label),
    [submitAnswer]
  );

  const answerCustom = useCallback(
    (attribute: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      return submitAnswer(attribute, trimmed, trimmed);
    },
    [submitAnswer]
  );

  const answerNoPreference = useCallback(
    (attribute: string) => submitAnswer(attribute, NO_PREFERENCE, "No preference"),
    [submitAnswer]
  );

  const runSearch = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    if (!sessionId) return;
    cancelInFlight();
    const controller = new AbortController();
    abortRef.current = controller;
    setError(null);
    setPhase("searching");
    lastActionRef.current = () => runSearch();
    try {
      const data = await searchConversationRequest(sessionId, controller.signal);
      setOutcome(data);
      setPhase(data.products.length > 0 ? "results" : "empty");
    } catch (err) {
      fail(err);
    } finally {
      abortRef.current = null;
    }
  }, [cancelInFlight, fail]);

  const searchNow = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    if (!sessionId) return;
    if (phase === "ready") {
      await runSearch();
      return;
    }
    say("user", "Search now");
    setQuestion(null);
    setPhase("thinking");
    try {
      const data = await answerConversationRequest(sessionId, {
        attribute: "searchNow",
        value: SEARCH_NOW,
      });
      applyTurn(data, { silent: true });
      await runSearch();
    } catch (err) {
      fail(err);
    }
  }, [applyTurn, fail, phase, runSearch, say]);

  // Free-text refinement after (or during) results: merge what we can parse,
  // keep the rest as keywords, then search again — never restart the interview.
  const refine = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      const sessionId = sessionIdRef.current;
      if (!trimmed || !sessionId) return;
      cancelInFlight();
      const controller = new AbortController();
      abortRef.current = controller;
      setError(null);
      setOutcome(null);
      say("user", trimmed);
      setQuestion(null);
      setPhase("thinking");
      lastActionRef.current = () => refine(trimmed);
      try {
        const data = await refineConversationRequest(sessionId, { text: trimmed }, controller.signal);
        applyTurn(data, { silent: false });
        if (data.result.readyToSearch && !data.result.nextQuestion) {
          await runSearch();
        }
      } catch (err) {
        fail(err);
      } finally {
        abortRef.current = null;
      }
    },
    [applyTurn, cancelInFlight, fail, runSearch, say]
  );

  const editPreference = useCallback(
    async (attribute: string, value: unknown) => {
      const sessionId = sessionIdRef.current;
      if (!sessionId) return;
      cancelInFlight();
      setError(null);
      setPhase("thinking");
      setOutcome(null);
      try {
        const data = await patchPreferencesRequest(sessionId, { [attribute]: value });
        say("assistant", "Preferences updated.");
        applyTurn(data, { silent: true });
      } catch (err) {
        fail(err);
      }
    },
    [applyTurn, cancelInFlight, fail, say]
  );

  const restart = useCallback(() => {
    const sessionId = sessionIdRef.current;
    if (sessionId) void deleteConversationRequest(sessionId);
    cancelInFlight();
    sessionIdRef.current = null;
    storeSession(null);
    storeTrace(null);
    setPhase("idle");
    setTranscript([]);
    setQuestion(null);
    setTurn(null);
    setOutcome(null);
    setError(null);
  }, [cancelInFlight]);

  const retry = useCallback(() => {
    const action = lastActionRef.current;
    setError(null);
    if (action) void action();
    else setPhase("idle");
  }, []);

  // Resume the full conversation trace (transcript + last question / result) if it
  // survived a reload, so the user keeps their thread instead of a blank page.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const trace = readStoredTrace();
    if (trace) {
      sessionIdRef.current = trace.sessionId;
      setTranscript(trace.transcript);
      setQuestion(trace.question);
      setTurn(trace.turn);
      setOutcome(trace.outcome);
      setPhase(trace.phase);
    } else {
      const stored = readStoredSession();
      if (stored) sessionIdRef.current = stored;
    }
    return () => abortRef.current?.abort();
  }, []);

  // Persist the trace on every change once we're past the empty landing state.
  useEffect(() => {
    if (!restored.current) return;
    if (phase === "idle" && transcript.length === 0) {
      storeTrace(null);
      return;
    }
    storeTrace({
      sessionId: sessionIdRef.current,
      phase,
      transcript,
      question,
      turn,
      outcome,
    });
  }, [phase, transcript, question, turn, outcome]);

  const busy = phase === "thinking" || phase === "searching";

  return {
    phase,
    busy,
    transcript,
    question,
    turn,
    outcome,
    error,
    sessionId: sessionIdRef.current,
    start,
    answerChoice,
    answerCustom,
    answerNoPreference,
    searchNow,
    runSearch,
    refine,
    editPreference,
    restart,
    retry,
  };
}
