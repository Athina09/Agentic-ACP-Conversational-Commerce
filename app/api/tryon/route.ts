import { NextRequest, NextResponse } from "next/server";
import {
  GenlookError,
  genlookConfigured,
  runGenlookTryOn,
} from "@/lib/fitting-room/genlook";

export const runtime = "nodejs";
export const maxDuration = 120;

/** POST /api/tryon — Genlook virtual try-on (upload → try-on → poll). */
export async function POST(req: NextRequest) {
  if (!genlookConfigured()) {
    return NextResponse.json(
      {
        error:
          "GENLOOK_API_KEY is not set. Add it to .env.local — get a free key at https://platform.genlook.app",
      },
      { status: 500 }
    );
  }

  try {
    const form = await req.formData();
    const personFile = form.get("personImage");
    const garmentImageUrl = form.get("garmentImageUrl");
    const productId = form.get("productId");
    const productName = form.get("productName");
    const productCategory = form.get("productCategory");

    if (!(personFile instanceof File)) {
      return NextResponse.json({ error: "Missing personImage file." }, { status: 400 });
    }
    if (typeof garmentImageUrl !== "string" || !garmentImageUrl) {
      return NextResponse.json({ error: "Missing garmentImageUrl." }, { status: 400 });
    }

    const externalId =
      typeof productId === "string" && productId.trim()
        ? `acp-${productId.trim()}`
        : `acp-${Buffer.from(garmentImageUrl).toString("base64url").slice(0, 24)}`;

    const title =
      typeof productName === "string" && productName.trim()
        ? productName.trim()
        : "Garment";

    const description =
      typeof productCategory === "string" && productCategory.trim()
        ? `${title} · ${productCategory.trim()}`
        : title;

    const { url, generationId } = await runGenlookTryOn({
      personImage: personFile,
      product: {
        externalId,
        title,
        description,
        imageUrl: garmentImageUrl,
      },
    });

    return NextResponse.json({ url, generationId });
  } catch (err) {
    console.error("Try-on generation failed:", err);
    if (err instanceof GenlookError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.status >= 400 && err.status < 600 ? err.status : 500 }
      );
    }
    const message =
      err instanceof Error ? err.message : "Generation failed. Please try again.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
