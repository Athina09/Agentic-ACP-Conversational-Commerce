import { NextResponse } from "next/server";
import { getCheckout, updateCheckout } from "@/lib/ucp/sessions";
import type { UcpBuyer, UcpLineItemInput } from "@/lib/ucp/types";

type RouteContext = { params: { id: string } };

export async function GET(_req: Request, { params }: RouteContext) {
  const session = getCheckout(params.id);
  if (!session) {
    return NextResponse.json(
      {
        ucp: { version: "2026-04-08", status: "error" },
        messages: [
          {
            type: "error",
            code: "not_found",
            content: `Checkout session '${params.id}' was not found.`,
            severity: "unrecoverable",
          },
        ],
      },
      { status: 404 }
    );
  }

  return NextResponse.json(session);
}

export async function PUT(req: Request, { params }: RouteContext) {
  try {
    const body = (await req.json()) as {
      line_items?: UcpLineItemInput[];
      buyer?: UcpBuyer;
    };

    if (!Array.isArray(body.line_items)) {
      return NextResponse.json(
        {
          ucp: { version: "2026-04-08", status: "error" },
          messages: [
            {
              type: "error",
              code: "invalid",
              content: "PUT must include a line_items array (full replacement).",
              severity: "unrecoverable",
            },
          ],
        },
        { status: 400 }
      );
    }

    const origin = new URL(req.url).origin;
    const session = updateCheckout(params.id, body.line_items, body.buyer, origin);
    if (!session) {
      return NextResponse.json(
        {
          ucp: { version: "2026-04-08", status: "error" },
          messages: [
            {
              type: "error",
              code: "not_found",
              content: `Checkout session '${params.id}' was not found.`,
              severity: "unrecoverable",
            },
          ],
        },
        { status: 404 }
      );
    }

    return NextResponse.json(session);
  } catch {
    return NextResponse.json(
      {
        ucp: { version: "2026-04-08", status: "error" },
        messages: [
          {
            type: "error",
            code: "invalid",
            content: "Invalid JSON body.",
            severity: "unrecoverable",
          },
        ],
      },
      { status: 400 }
    );
  }
}
