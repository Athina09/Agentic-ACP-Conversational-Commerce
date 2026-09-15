import { NextResponse } from "next/server";
import { ucpErrorResponse } from "@/lib/infrastructure/http/ucp";
import { completeCheckout } from "@/lib/application/checkout/sessions";
import type { RazorpayPaymentProof } from "@/lib/domain/checkout/types";

type RouteContext = { params: { id: string } };

export async function POST(req: Request, { params }: RouteContext) {
  let payment: RazorpayPaymentProof | undefined;
  try {
    const body = (await req.json()) as Partial<RazorpayPaymentProof>;
    if (body.razorpay_order_id && body.razorpay_payment_id && body.razorpay_signature) {
      payment = {
        razorpay_order_id: body.razorpay_order_id,
        razorpay_payment_id: body.razorpay_payment_id,
        razorpay_signature: body.razorpay_signature,
      };
    }
  } catch {
    payment = undefined;
  }

  const session = await completeCheckout(params.id, payment);
  if (!session) {
    return ucpErrorResponse(`Checkout session '${params.id}' was not found.`, 404, "not_found");
  }

  const blocked = session.messages.some(
    (message) =>
      message.type === "error" &&
      (message.code === "payment_required" ||
        message.code === "payment_unavailable" ||
        message.code === "over_budget" ||
        message.code === "not_ready" ||
        message.code === "payment_mismatch" ||
        message.code === "payment_invalid")
  );
  return NextResponse.json(session, { status: blocked ? 400 : 200 });
}
