import { NextRequest, NextResponse } from "next/server";
import { runTryOn, TryOnNotImplementedError } from "@/lib/tryon/pipeline";

/**
 * POST /api/tryon
 * Receives Virtual Try-On requests with user image and product info.
 * Privacy constraint: Images are processed strictly in-memory (request-scoped) and never logged or written to disk.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null);

    if (!body) {
      return NextResponse.json(
        {
          error: "Bad Request",
          message: "Invalid request payload. Expected JSON body.",
        },
        { status: 400 }
      );
    }

    const {
      userImage,
      productName,
      productCategory,
      productImage,
      productDescription,
      productColor,
      productAttributes,
    } = body;

    // Reject requests missing user image
    if (!userImage || typeof userImage !== "string" || userImage.trim() === "") {
      return NextResponse.json(
        {
          error: "Bad Request",
          message: "Missing required field: userImage (base64 string or image URL) is required.",
        },
        { status: 400 }
      );
    }

    // Reject requests missing product name or product category
    if (!productName || typeof productName !== "string" || productName.trim() === "") {
      return NextResponse.json(
        {
          error: "Bad Request",
          message: "Missing required field: productName is required.",
        },
        { status: 400 }
      );
    }

    if (!productCategory || typeof productCategory !== "string" || productCategory.trim() === "") {
      return NextResponse.json(
        {
          error: "Bad Request",
          message: "Missing required field: productCategory is required.",
        },
        { status: 400 }
      );
    }

    // Call Virtual Try-On pipeline logic (userImage remains in memory)
    const result = await runTryOn({
      userImage,
      productName,
      productCategory,
      productImage,
      productDescription,
      productColor,
      productAttributes,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error: unknown) {
    if (error instanceof TryOnNotImplementedError) {
      return NextResponse.json(
        {
          error: "Not Implemented",
          message: error.message,
          classifiedCategory: error.category,
          descriptionPreview: error.previewDescription,
          pipelineStatus: "ROUTED_AND_CLASSIFIED",
          note: "Pipeline classification and routing succeeded. Image generation model API is stubbed.",
        },
        { status: 501 }
      );
    }

    const errorMessage = error instanceof Error ? error.message : "An unexpected error occurred during Virtual Try-On processing.";

    return NextResponse.json(
      {
        error: "Internal Server Error",
        message: errorMessage,
      },
      { status: 500 }
    );
  }
}
