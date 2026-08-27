import { NextResponse } from "next/server";
import { getUcpManifest } from "@/lib/application/protocol/manifest";
import { emitProtocolTrace } from "@/lib/infrastructure/protocol/trace";

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  const profile = getUcpManifest(origin);
  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "GET",
    path: "/.well-known/ucp",
    status: 200,
    direction: "response",
    phase: "DISCOVER",
    label: "GET /.well-known/ucp",
    payload: profile,
  });
  return NextResponse.json(profile, {
    headers: {
      "Cache-Control": "public, max-age=60",
    },
  });
}
