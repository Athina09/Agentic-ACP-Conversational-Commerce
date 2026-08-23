import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return NextResponse.json({
    protocol: "UCP",
    version: "2026-04-08",
    message:
      "This is the Universal Commerce Protocol REST base. Open these URLs or use curl.",
    discovery: `${origin}/.well-known/ucp`,
    catalog: `${origin}/api/ucp/catalog`,
    catalog_search: `${origin}/api/ucp/catalog/search`,
    catalog_lookup: `${origin}/api/ucp/catalog/lookup`,
    catalog_product: `${origin}/api/ucp/catalog/product`,
    checkout_sessions: `${origin}/api/ucp/checkout-sessions`,
    example: {
      method: "POST",
      url: `${origin}/api/ucp/checkout-sessions`,
      body: {
        line_items: [{ item: { id: "p-oxford-black" }, quantity: 1 }],
      },
    },
  });
}
