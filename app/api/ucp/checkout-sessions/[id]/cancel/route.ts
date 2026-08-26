import { NextResponse } from "next/server";
import { ucpErrorResponse } from "@/lib/infrastructure/http/ucp";
import { cancelCheckout } from "@/lib/application/checkout/sessions";

type RouteContext = { params: { id: string } };

export async function POST(_req: Request, { params }: RouteContext) {
  const session = await cancelCheckout(params.id);
  if (!session) {
    return ucpErrorResponse(`Checkout session '${params.id}' was not found.`, 404, "not_found");
  }
  return NextResponse.json(session);
}
