import { NextRequest, NextResponse } from "next/server";
import { tryOnRequestSchema } from "@/lib/api/schemas";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { runTryOn, TryOnPipelineError } from "@/lib/tryon/pipeline";
import { logger } from "@/lib/logger";

export const maxDuration = 60; // Set Next.js route execution timeout to 60 seconds

const MAX_PAYLOAD_BYTES = 10 * 1024 * 1024; // 10MB limit

/**
 * POST /api/tryon
 * Receives Virtual Try-On requests with user image and product info.
 * Privacy constraint: Images are processed strictly in-memory (request-scoped) and never logged or stored to disk.
 */
export async function POST(req: NextRequest) {
  // 1. Rate Limiting Check
  const rateLimit = checkRateLimit(req, 15, 60 * 1000);
  if (!rateLimit.success) {
    return NextResponse.json(
      {
        error: "Too Many Requests",
        message: "Virtual Try-On rate limit exceeded. Please wait a minute before trying again.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.reset - Math.floor(Date.now() / 1000)),
        },
      }
    );
  }

  // 2. Payload Size Check
  const contentLength = req.headers.get("content-length");
  if (contentLength && parseInt(contentLength, 10) > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      {
        error: "Payload Too Large",
        message: "Image payload exceeds the maximum 10MB limit. Please upload or capture a smaller image.",
      },
      { status: 400 }
    );
  }

  try {
    const rawBody = await req.json().catch(() => null);

    if (!rawBody) {
      return NextResponse.json(
        {
          error: "Bad Request",
          message: "Invalid JSON payload in request body.",
        },
        { status: 400 }
      );
    }

    // Check payload size again after parsing if content-length header was missing/inaccurate
    if (typeof rawBody.userImage === "string" && rawBody.userImage.length > MAX_PAYLOAD_BYTES * 1.37) {
      return NextResponse.json(
        {
          error: "Payload Too Large",
          message: "Uploaded image exceeds the maximum 10MB size limit.",
        },
        { status: 400 }
      );
    }

    // 3. Zod Validation
    const validationResult = tryOnRequestSchema.safeParse(rawBody);
    if (!validationResult.success) {
      const firstIssue = validationResult.error.issues[0];
      const errorMsg = firstIssue ? `${firstIssue.path.join(".")}: ${firstIssue.message}` : "Invalid request schema.";
      return NextResponse.json(
        {
          error: "Bad Request",
          message: errorMsg,
          details: validationResult.error.format(),
        },
        { status: 400 }
      );
    }

    const input = validationResult.data;

    logger.info("Processing Virtual Try-On API Request", {
      productName: input.productName,
      productCategory: input.productCategory,
    });

    // 4. Run Pipeline (in-memory execution)
    const result = await runTryOn(input);

    return NextResponse.json(result, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof TryOnPipelineError) {
      return NextResponse.json(
        {
          error: err.code,
          message: err.message,
        },
        { status: err.statusCode }
      );
    }

    const message = err instanceof Error ? err.message : "An unexpected server error occurred.";
    logger.error("Unhandled error in /api/tryon route", { error: message });

    return NextResponse.json(
      {
        error: "Internal Server Error",
        message,
      },
      { status: 500 }
    );
  }
}
