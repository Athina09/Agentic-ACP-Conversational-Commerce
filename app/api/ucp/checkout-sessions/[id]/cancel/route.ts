import { NextResponse } from "next/server";
import { ucpErrorResponse } from "@/lib/ucp/http";
import { cancelCheckout } from "@/lib/ucp/sessions";

type RouteContext = { params: { id: string } };

export async function POST(_req: Request, { params }: RouteContext) {
  const session = cancelCheckout(params.id);
  if (!session) {
    return ucpErrorResponse(`Checkout session '${params.id}' was not found.`, 404, "not_found");
  }
  return NextResponse.json(session);
}
