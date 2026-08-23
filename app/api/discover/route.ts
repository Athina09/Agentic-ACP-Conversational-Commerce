import { NextResponse } from "next/server";
import { parseIntent } from "@/lib/agent/intent-parser";
import { selectCandidates } from "@/lib/agent/candidates";
import { searchMerchantCatalog } from "@/lib/ucp/catalog";

export async function POST(req: Request) {
  try {
    const body = await req.json();

    if (!body || typeof body.utterance !== "string" || body.utterance.trim() === "") {
      return NextResponse.json(
        { error: "Missing or invalid 'utterance' in request body." },
        { status: 400 }
      );
    }

    const utterance = body.utterance.trim();
    const constraints = await parseIntent(utterance);
    const { products, meta } = await searchMerchantCatalog(constraints);

    const quickcommerce = products.filter((product) => product.source === "quickcommerce");
    const bigcommerce = products.filter((product) => product.source === "bigcommerce");
    const amazon = products.filter((product) => product.source === "amazon");
    const remote = products.filter((product) => product.source === "ucp");
    const pool =
      quickcommerce.length > 0
        ? quickcommerce
        : bigcommerce.length > 0
          ? bigcommerce
          : amazon.length > 0
            ? amazon
            : remote.length > 0
              ? remote
              : products;
    const candidates = selectCandidates(
      pool,
      constraints,
      quickcommerce.length > 0 ? 8 : 4
    );

    return NextResponse.json({
      constraints,
      protocol: {
        acp: "discover",
        ucp: "dev.ucp.shopping.catalog.search",
        market: "IN",
        currency: "INR",
      },
      catalog: meta,
      candidates,
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body or server error." },
      { status: 400 }
    );
  }
}
