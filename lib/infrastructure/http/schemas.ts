import { z } from "zod";

const MAX_UTTERANCE = 2000;

export const chatRequestSchema = z.object({
  utterance: z.string().min(1).max(MAX_UTTERANCE).trim(),
  personalityId: z.string().optional().default("ava"),
  previous: z.record(z.string(), z.unknown()).optional(),
  history: z
    .array(
      z.object({
        role: z.string(),
        text: z.string(),
      })
    )
    .optional(),
  memory: z.record(z.string(), z.unknown()).optional(),
});

export const discoverRequestSchema = z.object({
  utterance: z.string().min(1).max(MAX_UTTERANCE).trim(),
  previous: z.record(z.string(), z.unknown()).optional(),
  history: z.array(z.unknown()).optional(),
  memory: z.record(z.string(), z.unknown()).optional(),
});

export const checkoutCreateSchema = z.object({
  line_items: z
    .array(
      z.object({
        item: z.object({ id: z.string() }),
        quantity: z.number().int().min(1).max(99),
      })
    )
    .min(1),
  buyer: z
    .object({
      email: z.string().email().optional(),
      first_name: z.string().optional(),
      last_name: z.string().optional(),
    })
    .optional(),
  products: z.array(z.unknown()).optional(),
  budgetConstraint: z
    .object({
      type: z.literal("budget_max"),
      value: z.number(),
      currency: z.string(),
      statedAt: z.number(),
    })
    .optional(),
});

export const bundleRequestSchema = z.object({
  utterance: z.string().min(1).max(MAX_UTTERANCE).trim(),
});

export const returnCreateSchema = z.object({
  orderId: z.string().min(1),
  itemId: z.string().optional(),
  reason: z.string().min(1),
  type: z.enum(["return", "exchange"]).default("return"),
  exchangeDetails: z
    .object({
      desiredSize: z.string().optional(),
      desiredColor: z.string().optional(),
      desiredVariant: z.string().optional(),
    })
    .optional(),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
export type DiscoverRequest = z.infer<typeof discoverRequestSchema>;
export type BundleRequest = z.infer<typeof bundleRequestSchema>;
export type ReturnCreateRequest = z.infer<typeof returnCreateSchema>;

