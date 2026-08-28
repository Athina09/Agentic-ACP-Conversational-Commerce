export type ProtocolChannel = "ucp" | "acp" | "fsm";
export type ProtocolKind = "http" | "state" | "info";
export type ProtocolDirection = "request" | "response";
export type ProtocolPhase =
  | "IDLE"
  | "DISCOVER"
  | "AWAITING_CONFIRMATION"
  | "CONFIRMED"
  | "COMPLETED";

export type ProtocolTraceEvent = {
  id: string;
  ts: number;
  channel: ProtocolChannel;
  kind: ProtocolKind;
  label: string;
  method?: string;
  path?: string;
  status?: number;
  direction?: ProtocolDirection;
  phase?: ProtocolPhase;
  payload: unknown;
};

export type ProtocolTraceInput = Omit<ProtocolTraceEvent, "id" | "ts" | "payload"> & {
  payload?: unknown;
};

const MAX_BUFFER = 120;
const IMAGE_KEY = /image|photo|thumbnail|avatar|base64/i;

type Listener = (event: ProtocolTraceEvent) => void;

type TraceBus = {
  seq: number;
  buffer: ProtocolTraceEvent[];
  listeners: Set<Listener>;
};

function bus(): TraceBus {
  const g = globalThis as typeof globalThis & { __acpProtocolTrace?: TraceBus };
  if (!g.__acpProtocolTrace) {
    g.__acpProtocolTrace = { seq: 0, buffer: [], listeners: new Set() };
  }
  return g.__acpProtocolTrace;
}

export function compactForTrace(value: unknown, depth = 0): unknown {
  if (value == null || typeof value !== "object") {
    if (typeof value === "string" && value.length > 280) {
      return `${value.slice(0, 277)}…`;
    }
    return value;
  }
  if (depth > 6) return "[…]";
  if (Array.isArray(value)) {
    const rows = value.slice(0, 8).map((row) => compactForTrace(row, depth + 1));
    if (value.length > 8) rows.push(`…+${value.length - 8} more`);
    return rows;
  }
  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (IMAGE_KEY.test(key) && typeof entry === "string") {
      out[key] = entry.length > 64 ? `${entry.slice(0, 48)}…` : entry;
      continue;
    }
    out[key] = compactForTrace(entry, depth + 1);
  }
  return out;
}

export function makeTraceEvent(input: ProtocolTraceInput): ProtocolTraceEvent {
  const slot = bus();
  slot.seq += 1;
  const rand = Math.random().toString(36).slice(2, 8);
  return {
    ...input,
    id: `trc_${slot.seq.toString(36)}_${Date.now().toString(36)}_${rand}`,
    ts: Date.now(),
    payload: compactForTrace(input.payload ?? {}),
  };
}

export function emitProtocolTrace(input: ProtocolTraceInput): ProtocolTraceEvent {
  const event = makeTraceEvent(input);
  const slot = bus();
  slot.buffer.push(event);
  if (slot.buffer.length > MAX_BUFFER) {
    slot.buffer.splice(0, slot.buffer.length - MAX_BUFFER);
  }
  for (const listener of Array.from(slot.listeners)) {
    try {
      listener(event);
    } catch {
      /* a broken SSE client must not stall checkout */
    }
  }
  return event;
}

export function recentProtocolTraces(): ProtocolTraceEvent[] {
  return [...bus().buffer];
}

export function subscribeProtocolTrace(listener: Listener): () => void {
  const slot = bus();
  slot.listeners.add(listener);
  return () => {
    slot.listeners.delete(listener);
  };
}

export function ingestProtocolTrace(raw: unknown): ProtocolTraceEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Partial<ProtocolTraceEvent>;
  if (typeof row.label !== "string" || typeof row.channel !== "string" || typeof row.kind !== "string") {
    return null;
  }
  if (typeof row.id === "string" && typeof row.ts === "number") {
    const event = {
      id: row.id,
      ts: row.ts,
      channel: row.channel as ProtocolChannel,
      kind: row.kind as ProtocolKind,
      label: row.label,
      method: row.method,
      path: row.path,
      status: row.status,
      direction: row.direction,
      phase: row.phase,
      payload: compactForTrace(row.payload ?? {}),
    } satisfies ProtocolTraceEvent;
    const slot = bus();
    if (slot.buffer.some((item) => item.id === event.id)) return event;
    slot.buffer.push(event);
    if (slot.buffer.length > MAX_BUFFER) {
      slot.buffer.splice(0, slot.buffer.length - MAX_BUFFER);
    }
    for (const listener of Array.from(slot.listeners)) listener(event);
    return event;
  }
  return emitProtocolTrace({
    channel: row.channel as ProtocolChannel,
    kind: row.kind as ProtocolKind,
    label: row.label,
    method: row.method,
    path: row.path,
    status: row.status,
    direction: row.direction,
    phase: row.phase,
    payload: row.payload,
  });
}

export function clearProtocolTraces() {
  bus().buffer = [];
}

export function protocolTraceCount() {
  return { buffered: bus().buffer.length, listeners: bus().listeners.size };
}
