import { NextResponse } from "next/server";
import { UCP_VERSION } from "@/lib/domain/checkout/types";

export function requestOrigin(req: Request) {
  return new URL(req.url).origin;
}

export function ucpErrorResponse(content: string, status: number, code = "invalid") {
  return NextResponse.json(
    {
      ucp: { version: UCP_VERSION, status: "error" },
      messages: [
        {
          type: "error",
          code,
          content,
          severity: "unrecoverable" as const,
        },
      ],
    },
    { status }
  );
}
