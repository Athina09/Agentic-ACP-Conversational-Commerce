import { z } from "zod";

/**
 * Zod validation schema for Virtual Try-On API requests (/api/tryon).
 */
export const tryOnRequestSchema = z.object({
  userImage: z.string().min(1, "Missing required field: userImage."),
  productName: z.string().min(1, "Missing required field: productName."),
  productCategory: z.string().min(1, "Missing required field: productCategory."),
  productImage: z.string().optional(),
  productDescription: z.string().optional(),
  productColor: z.string().optional(),
  productAttributes: z.record(z.string(), z.unknown()).optional(),
});

export type TryOnRequestSchema = z.infer<typeof tryOnRequestSchema>;
