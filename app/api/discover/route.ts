import { NextResponse } from "next/server";
import { getProducts } from "@/lib/catalog";
import { parseIntent } from "@/lib/agent/intent-parser";
import { selectCandidates } from "@/lib/agent/candidates";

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
    const products = getProducts();
    const candidates = selectCandidates(products, constraints, 4);

    return NextResponse.json({
      constraints,
      candidates,
    });
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body or server error." },
      { status: 400 }
    );
  }
}
