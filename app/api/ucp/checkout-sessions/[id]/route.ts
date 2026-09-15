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
  if (!body || typeof body !== "object" || Array.isArray(body)) return ucpErrorResponse("Expected an update object.", 400);
  if (body.line_items !== undefined && !Array.isArray(body.line_items)) return ucpErrorResponse("line_items must be an array.", 400);
  if (body.buyer && (typeof body.buyer.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.buyer.email))) return ucpErrorResponse("Enter a valid email address.", 400);
  if (body.shipping && (typeof body.shipping.address !== "string" || !body.shipping.address.trim() || typeof body.shipping.postal_code !== "string" || !/^[1-9][0-9]{5}$/.test(body.shipping.postal_code))) return ucpErrorResponse("Enter a street address and a valid six-digit PIN code.", 400);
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
