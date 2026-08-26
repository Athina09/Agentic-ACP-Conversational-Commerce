import { NextResponse } from "next/server";
import { requestOrigin, ucpErrorResponse } from "@/lib/infrastructure/http/ucp";
import { getCheckout, updateCheckout } from "@/lib/application/checkout/sessions";
import type { UcpBuyer, UcpLineItemInput, UcpShipping } from "@/lib/domain/checkout/types";

type RouteContext = { params: { id: string } };

type UpdateBody = {
  line_items?: UcpLineItemInput[];
  buyer?: UcpBuyer;
  shipping?: UcpShipping;
};

export async function GET(_req: Request, { params }: RouteContext) {
  const session = await getCheckout(params.id);
  if (!session) {
    return ucpErrorResponse(`Checkout session '${params.id}' was not found.`, 404, "not_found");
  }
  return NextResponse.json(session);
}

async function applyUpdate(req: Request, id: string, requireLineItems: boolean) {
  const body = (await req.json()) as UpdateBody;
  if (requireLineItems && !Array.isArray(body.line_items)) {
    return ucpErrorResponse("PUT must include a line_items array (full replacement).", 400);
  }
  const session = await updateCheckout(
    id,
    body.line_items,
    body.buyer,
    requestOrigin(req),
    body.shipping
  );
  if (!session) {
    return ucpErrorResponse(`Checkout session '${id}' was not found.`, 404, "not_found");
  }
  return NextResponse.json(session);
}

export async function PUT(req: Request, { params }: RouteContext) {
  try {
    return await applyUpdate(req, params.id, true);
  } catch {
    return ucpErrorResponse("Invalid JSON body.", 400);
  }
}

export async function POST(req: Request, { params }: RouteContext) {
  try {
    return await applyUpdate(req, params.id, false);
  } catch {
    return ucpErrorResponse("Invalid JSON body.", 400);
  }
}
