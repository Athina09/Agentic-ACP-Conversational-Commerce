import { getProductById } from "@/lib/infrastructure/persistence/catalog";
import { STORE_NAME } from "@/lib/domain/market";
import { createRazorpayOrder, razorpayConfigured, razorpayPublicKeyId } from "@/lib/infrastructure/payments/razorpay";
import type { UcpBuyer, UcpCheckoutSession } from "@/lib/domain/checkout/types";

export async function attachRazorpayOrder(
  session: UcpCheckoutSession,
  buyer: UcpBuyer | undefined
): Promise<string | undefined> {
  if (!razorpayConfigured() || session.status !== "ready_for_complete") return undefined;

  const totalPaise = session.totals.find((entry) => entry.type === "total")?.amount ?? 0;
  const listed = session.line_items[0]?.item;
  const listedProduct = listed?.id ? getProductById(listed.id) : undefined;
  const merchant = listedProduct?.merchant || STORE_NAME;
  const title = listed?.title || "ACP order";

  try {
    const order = await createRazorpayOrder({
      amountPaise: totalPaise,
      receipt: session.id,
      notes: {
        ucp_session_id: session.id,
        merchant,
        product: title.slice(0, 120),
        shipping_address: [session.shipping?.address, session.shipping?.city, session.shipping?.postal_code].filter(Boolean).join(", "),
      },
    });
    const keyId = razorpayPublicKeyId();
    if (keyId) {
      session.razorpay = {
        keyId,
        orderId: order.id,
        amount: order.amount,
        currency: order.currency || "INR",
        name: merchant,
        description: `${title} · Sold by ${merchant} · ${STORE_NAME}`,
        image: listedProduct?.image_url || listed?.image_url,
        notes: {
          ucp_session_id: session.id,
          merchant,
          product: title.slice(0, 120),
          source: listedProduct?.source || "acp",
          store: STORE_NAME,
          shipping_address: [session.shipping?.address, session.shipping?.city, session.shipping?.postal_code].filter(Boolean).join(", "),
        },
        prefill: {
          name:
            [buyer?.first_name, buyer?.last_name].filter(Boolean).join(" ") ||
            buyer?.full_name ||
            "",
          email: buyer?.email,
        },
      };
    }
    return order.id;
  } catch (error) {
    session.status = "incomplete";
    session.messages.push({
      type: "error",
      code: "payment_unavailable",
      content:
        error instanceof Error
          ? error.message
          : "Payment could not start. Check Razorpay keys and try again.",
      severity: "recoverable",
    });
    return undefined;
  }
}
