import { NextResponse } from "next/server";
import { parseIntent } from "@/lib/agent/intent-parser";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { selectCandidates } from "@/lib/agent/candidates";
import { bindProductsToIntent } from "@/lib/agent/bind-intent";
import { shopTalk } from "@/lib/agent/shop-talk";
import { rerankToIntent } from "@/lib/agent/rerank";
import { getLocalProducts } from "@/lib/catalog";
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
    const previous =
      body.previous && typeof body.previous === "object"
        ? (body.previous as ConstraintSet)
        : undefined;
    const history = Array.isArray(body.history)
      ? body.history.filter(
          (turn: unknown): turn is { role: string; text: string } =>
            Boolean(
              turn &&
                typeof turn === "object" &&
                "role" in turn &&
                "text" in turn &&
                typeof (turn as { text: unknown }).text === "string"
            )
        )
      : [];
    const memory =
      body.memory && typeof body.memory === "object"
        ? (body.memory as { lookingFor?: string; lastPicks?: string[]; lastOrder?: string })
        : undefined;
    const constraints = await parseIntent(utterance, previous);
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
    let bound = bindProductsToIntent(pool, constraints);
    if (bound.length === 0) {
      bound = bindProductsToIntent(getLocalProducts(), constraints);
    }

    const cheaperAsk = /\b(cheaper|sasta|lower)\b/i.test(utterance);
    const ranked =
      cheaperAsk || bound.length <= 6 ? bound : await rerankToIntent(bound, constraints);
    let candidates = selectCandidates(
      ranked,
      constraints,
      ranked.length > 0 ? Math.min(6, ranked.length) : 4
    );
    const cheapestFloor =
      cheaperAsk &&
      candidates.length > 0 &&
      previous?.maxPrice != null &&
      candidates.every((row) => row.product.price >= (constraints.maxPrice ?? 0));

    if (cheapestFloor) {
      candidates = [...candidates]
        .sort((a, b) => a.product.price - b.product.price)
        .map((candidate) => ({ ...candidate, tradeoff: undefined }));
    }

    const { reply, followUps, usedAI } = await shopTalk({
      utterance,
      constraints,
      candidates,
      cheapestFloor,
      history,
      memory,
    });

    return NextResponse.json({
      constraints,
      reply,
      followUps,
      usedAI,
      protocol: {
        acp: "discover",
        ucp: "dev.ucp.shopping.catalog.search",
        market: "IN",
        currency: "INR",
        query: constraints.searchQuery,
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
