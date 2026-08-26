export type TryOnCategory =
  | "clothing"
  | "shoes"
  | "accessories"
  | "makeup"
  | "lipstick"
  | "other";

export interface TryOnInput {
  userImage: string; // Base64 encoded string or URL of the user photo
  productImage?: string; // URL or base64 of the product image
  productName: string;
  productCategory: string;
  productDescription?: string;
  productColor?: string;
  productAttributes?: Record<string, unknown>;
}

export interface TryOnResult {
  generatedImageBase64: string; // Base64 image data URL (data:image/png;base64,...) or raw base64
  productName: string;
  productCategory: TryOnCategory;
  selectedShade?: string;
  description: string;
  disclaimer: string;
}
