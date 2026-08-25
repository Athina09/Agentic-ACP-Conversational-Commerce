import { NextResponse } from "next/server";
import { completeCheckout } from "@/lib/ucp/sessions";
import type { RazorpayPaymentProof } from "@/lib/ucp/types";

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

  const session = completeCheckout(params.id, payment);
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

  const blocked = session.messages.some(
    (message) =>
      message.type === "error" &&
      (message.code === "payment_required" ||
        message.code === "payment_mismatch" ||
        message.code === "payment_invalid")
  );
  return NextResponse.json(session, { status: blocked ? 400 : 200 });
}
