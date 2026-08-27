import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { bundleRequestSchema } from "@/lib/infrastructure/http/schemas";
import { parseBundleIntent } from "@/lib/agent/bundle-intent";
import { composeBundle } from "@/lib/agent/compose-bundle";

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const body = bundleRequestSchema.parse(raw);

    const constraints =
      parseBundleIntent(body.utterance) || {
        rawUtterance: body.utterance,
        requiredCategories: ["clothing", "footwear", "accessories"],
        useCase: "custom bundle",
      };

    const bundle = await composeBundle(constraints);

    return NextResponse.json({
      constraints,
      bundle,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid request body." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "Failed to compose bundle." },
      { status: 500 }
    );
  }
}
