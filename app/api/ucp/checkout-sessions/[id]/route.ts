import { NextResponse } from "next/server";
import { requestOrigin, ucpErrorResponse } from "@/lib/infrastructure/http/ucp";
import { getCheckout, updateCheckout } from "@/lib/application/checkout/sessions";
import type { UcpBuyer, UcpLineItemInput } from "@/lib/domain/checkout/types";

type RouteContext = { params: { id: string } };

export async function GET(_req: Request, { params }: RouteContext) {
  const session = await getCheckout(params.id);
  if (!session) {
    return ucpErrorResponse(`Checkout session '${params.id}' was not found.`, 404, "not_found");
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
      return ucpErrorResponse("PUT must include a line_items array (full replacement).", 400);
    }

    const session = await updateCheckout(params.id, body.line_items, body.buyer, requestOrigin(req));
    if (!session) {
      return ucpErrorResponse(`Checkout session '${params.id}' was not found.`, 404, "not_found");
    }

    return NextResponse.json(session);
  } catch {
    return ucpErrorResponse("Invalid JSON body.", 400);
  }
}
