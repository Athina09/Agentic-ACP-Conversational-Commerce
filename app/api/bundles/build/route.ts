import { NextResponse } from "next/server";
import { buildBundle, buildTemplateBundle } from "@/lib/bundles";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/**
 * POST /api/bundles/build
 * body: { type?: string, categories?: string[], maxBudget?: number }
 *  - `type`       → build a template bundle
 *  - `categories` → build a custom bundle from the shopper's own list
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    type?: unknown;
    categories?: unknown;
    maxBudget?: unknown;
  };

  const maxBudget =
    typeof body.maxBudget === "number" && body.maxBudget > 0 ? body.maxBudget : undefined;

  try {
    if (Array.isArray(body.categories) && body.categories.length > 0) {
      const categories = body.categories
        .map((c) => String(c).trim())
        .filter(Boolean)
        .slice(0, 8);
      if (categories.length === 0) {
        return NextResponse.json({ error: "categories cannot be empty" }, { status: 400 });
      }
      const bundle = await buildBundle(categories, {
        type: "custom",
        label: "Custom bundle",
        maxBudget,
      });
      return NextResponse.json(bundle);
    }

    if (typeof body.type === "string" && body.type.trim()) {
      const bundle = await buildTemplateBundle(body.type.trim(), maxBudget);
      const status = bundle.categoryFailed?.startsWith("unknown bundle type") ? 422 : 200;
      return NextResponse.json(bundle, { status });
    }

    return NextResponse.json(
      { error: "provide `type` (a template) or `categories` (a custom list)" },
      { status: 400 }
    );
  } catch (err) {
    console.error("bundle build failed:", err);
    return NextResponse.json({ error: "Bundle build failed. Try again." }, { status: 500 });
  }
}
