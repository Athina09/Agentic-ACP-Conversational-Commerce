import { GoogleGenAI } from "@google/genai";
import { TryOnInput, TryOnResult, TryOnCategory } from "./types";
import { classifyProductCategory } from "./classify-category";
import { logger } from "@/lib/logger";

export class TryOnPipelineError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode: number = 500, code: string = "TRYON_ERROR") {
    super(message);
    this.name = "TryOnPipelineError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface ImagePartData {
  inlineData: {
    mimeType: string;
    data: string;
  };
}

interface TextPartData {
  text: string;
}

type GeminiContentPart = ImagePartData | TextPartData;

/**
 * Normalizes input image string (Data URL or HTTP URL or raw base64) into raw base64 and mimeType.
 */
async function normalizeImageData(
  imageInput: string
): Promise<{ base64: string; mimeType: string }> {
  if (!imageInput || typeof imageInput !== "string") {
    throw new TryOnPipelineError("Invalid image input provided.", 400, "INVALID_IMAGE_INPUT");
  }

  // Data URL format: data:image/png;base64,...
  if (imageInput.startsWith("data:")) {
    const matches = imageInput.match(/^data:(image\/[a-zA-Z+.-]+);base64,(.+)$/);
    if (matches && matches.length === 3) {
      return { mimeType: matches[1], base64: matches[2] };
    }
    throw new TryOnPipelineError("Malformed Data URL format for image.", 400, "MALFORMED_IMAGE_DATA_URL");
  }

  // Remote URL format: fetch and convert to base64
  if (imageInput.startsWith("http://") || imageInput.startsWith("https://")) {
    try {
      const res = await fetch(imageInput);
      if (!res.ok) {
        throw new Error(`Failed to fetch image from URL: ${res.statusText}`);
      }
      const arrayBuffer = await res.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const mimeType = res.headers.get("content-type") || "image/jpeg";
      return { mimeType, base64: buffer.toString("base64") };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to fetch remote image";
      throw new TryOnPipelineError(msg, 400, "IMAGE_FETCH_FAILED");
    }
  }

  // Default raw base64 string assumption
  return { mimeType: "image/jpeg", base64: imageInput };
}

/**
 * Generates client-side description text and mandatory disclaimer for Virtual Try-On.
 */
export function generateTryOnDescription(
  productName: string,
  category: TryOnCategory,
  productColor?: string
): { description: string; disclaimer: string } {
  const shadeSuffix = productColor ? ` in shade/color '${productColor}'` : "";
  const description = `AI Try-On Preview: This preview shows how the selected ${productName}${shadeSuffix} may look on you under the lighting conditions of your photo.`;
  const disclaimer = `Disclaimer: This visualization is an AI-generated estimate intended for reference only and does not guarantee exact real-world fit, fabric drape, skin match, or physical appearance.`;

  return { description, disclaimer };
}

/**
 * Main pipeline routing and execution using Gemini 2.5 Flash Image ("gemini-2.5-flash-image").
 */
export async function runTryOn(input: TryOnInput): Promise<TryOnResult> {
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey.trim() === "") {
    logger.error("GEMINI_API_KEY environment variable is not set");
    throw new TryOnPipelineError(
      "GEMINI_API_KEY is not configured in environment variables.",
      500,
      "MISSING_API_KEY"
    );
  }

  const category = classifyProductCategory(input.productCategory, input.productName);

  logger.info("Executing Try-On Pipeline", {
    productName: input.productName,
    classifiedCategory: category,
  });

  const userImg = await normalizeImageData(input.userImage);

  // Build prompt based on category path
  let promptText = "";
  if (category === "makeup" || category === "lipstick") {
    promptText =
      `Virtual Try-On Task (Makeup / Beauty): Modify only the facial region of the person in the provided photo to apply the makeup product "${input.productName}". ` +
      (input.productColor ? `Color / Shade: ${input.productColor}. ` : "") +
      (input.productDescription ? `Details: ${input.productDescription}. ` : "") +
      `Preserve natural face shape, facial identity, skin texture, lighting, hair, and background completely. ` +
      `Only render the makeup product seamlessly on the appropriate facial features (e.g. lips for lipstick).`;
  } else {
    // Fashion path (clothing, shoes, accessories)
    promptText =
      `Virtual Try-On Task (Fashion): Generate a photo showing the person from the uploaded photo wearing or using the product "${input.productName}". ` +
      `Category: ${category}. ` +
      (input.productColor ? `Color / Shade: ${input.productColor}. ` : "") +
      (input.productDescription ? `Product Description: ${input.productDescription}. ` : "") +
      `Strictly preserve the person's face, body proportions, pose, skin tone, and background. ` +
      `Modify only the relevant clothing or accessory region to fit the item naturally and realistically onto the person.`;
  }

  // Construct contents array with user image & optional product image
  const parts: GeminiContentPart[] = [
    {
      inlineData: {
        mimeType: userImg.mimeType,
        data: userImg.base64,
      },
    },
  ];

  if (input.productImage) {
    try {
      const prodImg = await normalizeImageData(input.productImage);
      parts.push({
        inlineData: {
          mimeType: prodImg.mimeType,
          data: prodImg.base64,
        },
      });
    } catch {
      // If product image fetch fails, proceed with prompt description only
    }
  }

  parts.push({ text: promptText });

  const ai = new GoogleGenAI({ apiKey });

  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash-image",
      contents: [
        {
          role: "user",
          parts: parts as unknown as Array<{ text?: string; inlineData?: { mimeType: string; data: string } }>,
        },
      ],
    });

    const candidate = response.candidates?.[0];

    if (!candidate) {
      throw new TryOnPipelineError(
        "Gemini API returned no response candidates. Request may have been filtered.",
        500,
        "NO_CANDIDATES"
      );
    }

    if (candidate.finishReason && candidate.finishReason === "SAFETY") {
      throw new TryOnPipelineError(
        "The Virtual Try-On request was blocked by Gemini safety filters. Please try another photo.",
        400,
        "SAFETY_BLOCKED"
      );
    }

    const responseParts = candidate.content?.parts || [];
    let generatedImageBase64: string | null = null;
    let modelTextOutput = "";

    for (const part of responseParts) {
      const partWithInlineData = part as { inlineData?: { mimeType?: string; data?: string }; text?: string };
      if (partWithInlineData.inlineData?.data) {
        const mime = partWithInlineData.inlineData.mimeType || "image/png";
        generatedImageBase64 = `data:${mime};base64,${partWithInlineData.inlineData.data}`;
      } else if (partWithInlineData.text) {
        modelTextOutput += partWithInlineData.text + " ";
      }
    }

    if (!generatedImageBase64) {
      logger.warn("Gemini model returned response without image inlineData", {
        finishReason: candidate.finishReason,
        textOutput: modelTextOutput.trim(),
      });
      throw new TryOnPipelineError(
        "Gemini model did not return a generated image preview. Please try again with a clearer photo.",
        502,
        "NO_IMAGE_IN_RESPONSE"
      );
    }

    const { description, disclaimer } = generateTryOnDescription(
      input.productName,
      category,
      input.productColor
    );

    return {
      generatedImageBase64,
      productName: input.productName,
      productCategory: category,
      selectedShade: input.productColor,
      description: modelTextOutput.trim() ? `${modelTextOutput.trim()} — ${description}` : description,
      disclaimer,
    };
  } catch (err: unknown) {
    if (err instanceof TryOnPipelineError) {
      throw err;
    }

    const errorMessage = err instanceof Error ? err.message : "Unexpected Gemini API error";
    logger.error("Error calling Gemini Try-On API", { error: errorMessage });

    if (errorMessage.includes("429") || errorMessage.toLowerCase().includes("quota")) {
      throw new TryOnPipelineError(
        "Gemini API rate limit exceeded or quota exhausted. Please wait a moment and try again.",
        429,
        "RATE_LIMIT_EXCEEDED"
      );
    }

    throw new TryOnPipelineError(
      `Virtual Try-On generation failed: ${errorMessage}`,
      500,
      "GEMINI_API_ERROR"
    );
  }
}
