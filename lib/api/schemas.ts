import { z } from "zod";

/**
 * Zod validation schema for Virtual Try-On API requests (/api/tryon).
 */
export const tryOnRequestSchema = z.object({
  userImage: z
    .string({
      required_error: "Missing required field: userImage.",
      invalid_type_error: "userImage must be a base64 string or image URL.",
    })
    .min(1, "userImage cannot be empty."),
  productName: z
    .string({
      required_error: "Missing required field: productName.",
      invalid_type_error: "productName must be a string.",
    })
    .min(1, "productName cannot be empty."),
  productCategory: z
    .string({
      required_error: "Missing required field: productCategory.",
      invalid_type_error: "productCategory must be a string.",
    })
    .min(1, "productCategory cannot be empty."),
  productImage: z.string().optional(),
  productDescription: z.string().optional(),
  productColor: z.string().optional(),
  productAttributes: z.record(z.unknown()).optional(),
});

export type TryOnRequestSchema = z.infer<typeof tryOnRequestSchema>;
