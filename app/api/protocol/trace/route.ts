import { NextResponse } from "next/server";
import {
  clearProtocolTraces,
  ingestProtocolTrace,
  recentProtocolTraces,
  subscribeProtocolTrace,
  type ProtocolTraceEvent,
} from "@/lib/infrastructure/protocol/trace";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function encodeEvent(event: ProtocolTraceEvent) {
  return `id: ${event.id}\ndata: ${JSON.stringify(event)}\n\n`;
}

export async function GET(req: Request) {
  const encoder = new TextEncoder();
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      for (const event of recentProtocolTraces()) {
        send(encodeEvent(event));
      }

      const unsubscribe = subscribeProtocolTrace((event) => send(encodeEvent(event)));
      const ping = setInterval(() => send(": ping\n\n"), 15_000);

      cleanup = () => {
        clearInterval(ping);
        unsubscribe();
      };

      req.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export async function POST(req: Request) {
  try {
    const event = ingestProtocolTrace(await req.json());
    if (!event) {
      return NextResponse.json({ error: "Invalid trace event." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, id: event.id });
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
}

export async function DELETE() {
  clearProtocolTraces();
  return NextResponse.json({ ok: true });
}
