import { TryOnInput, TryOnResult, TryOnCategory } from "./types";
import { classifyProductCategory } from "./classify-category";

/**
 * Custom Error raised when image generation step is attempted without a live image model API.
 */
export class TryOnNotImplementedError extends Error {
  public readonly statusCode: number = 501;
  public readonly category: TryOnCategory;
  public readonly previewDescription: string;

  constructor(category: TryOnCategory, previewDescription: string) {
    super(
      `Virtual Try-On generation for '${category}' is not implemented yet — needs a real image-generation API.`
    );
    this.name = "TryOnNotImplementedError";
    this.category = category;
    this.previewDescription = previewDescription;
  }
}

/**
 * STUB: Fashion Try-On Generation Path (clothing, shoes, accessories).
 * 
 * --- Implementation Requirements for Production Image Generation API ---
 * To connect a real fashion try-on model:
 * 1. API Selection: Integrate a dedicated virtual try-on / garment transfer API 
 *    (e.g., Fashn AI, SDXL Inpainting, AnyDoor, or Kolors VTO model).
 * 2. Inputs Required:
 *    - User Image (base64 or pre-signed storage URL): Reference image preserving user face, pose, body shape, and background.
 *    - Product Image: Source image of the garment or accessory.
 *    - Masking: Auto-segmentation or target clothing region mask.
 * 3. Output Processing:
 *    - Synthesizes user identity + new clothing item.
 *    - Returns pre-signed URL or base64 of generated result image.
 */
async function generateFashionTryOn(
  _input: TryOnInput,
  category: TryOnCategory,
  description: string
): Promise<never> {
  // Privacy check: input.userImage is kept strictly in-memory and not logged/persisted.
  throw new TryOnNotImplementedError(category, description);
}

/**
 * STUB: Makeup Try-On Generation Path (makeup, lipstick).
 * 
 * --- Implementation Requirements for Production Image Generation API ---
 * To connect a real makeup try-on model:
 * 1. API Selection: Integrate a facial landmark detection & color transfer API 
 *    (e.g., ModiFace, Face parsing + SD Inpainting, or AR Makeup SDK).
 * 2. Inputs Required:
 *    - User Image (base64 or pre-signed storage URL): High-resolution facial portrait.
 *    - Shade / Color Attributes: Hex color code, RGB, or product shade name (e.g., "#C8102E" or "Ruby Red").
 *    - Target Region: Lips (for lipstick) or Eyes/Cheeks/Skin (for makeup).
 * 3. Output Processing:
 *    - Overlays realistic color tint and texture while preserving user skin tone, lighting, and facial expression.
 *    - Returns pre-signed URL or base64 of generated facial result image.
 */
async function generateMakeupTryOn(
  _input: TryOnInput,
  category: TryOnCategory,
  description: string
): Promise<never> {
  // Privacy check: input.userImage is kept strictly in-memory and not logged/persisted.
  throw new TryOnNotImplementedError(category, description);
}

/**
 * Generates client-side description text for the Virtual Try-On result preview.
 * Includes product details and a clear visualization disclaimer.
 */
export function generateTryOnDescription(
  productName: string,
  category: TryOnCategory,
  productColor?: string
): string {
  const shadeSuffix = productColor ? ` in shade/color '${productColor}'` : "";
  return (
    `AI Try-On Preview: This preview shows how the selected ${productName}${shadeSuffix} ` +
    `may look on you under the lighting conditions of your uploaded photo. ` +
    `Disclaimer: This visualization is an AI-generated estimate intended for reference only and ` +
    `does not guarantee exact real-world fit, fabric drape, skin match, or physical appearance.`
  );
}

/**
 * Main entry point for Virtual Try-On Agent routing and execution.
 * Classifies product category, builds preview description text, and routes payload
 * to fashion vs makeup try-on pipelines.
 * 
 * PRIVACY GUARANTEE:
 * Uploaded user images (userImage) are held in request memory only.
 * They are never written to disk, cached, or logged to console/files.
 */
export async function runTryOn(input: TryOnInput): Promise<TryOnResult> {
  const category = classifyProductCategory(input.productCategory, input.productName);
  const description = generateTryOnDescription(
    input.productName,
    category,
    input.productColor
  );

  const isMakeup = category === "makeup" || category === "lipstick";

  if (isMakeup) {
    return await generateMakeupTryOn(input, category, description);
  } else {
    return await generateFashionTryOn(input, category, description);
  }
}
