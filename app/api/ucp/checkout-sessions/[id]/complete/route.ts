import { NextResponse } from "next/server";
import { completeCheckout } from "@/lib/ucp/sessions";

type RouteContext = { params: { id: string } };

export async function POST(_req: Request, { params }: RouteContext) {
  const session = completeCheckout(params.id);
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
