import type { ConstraintSet } from "@/lib/domain/shopping/intent";

/** Items where material/colour/budget vary enough that asking first genuinely
 * narrows things down, instead of just adding friction (e.g. milk, a laptop). */
export const CLARIFIABLE_NOUNS = new Set([
  "saree",
  "kurti",
  "kurta",
  "lehenga",
  "dress",
  "gown",
  "salwar",
  "anarkali",
]);

export function needsPreferenceClarification(
  constraints: ConstraintSet,
  previous?: ConstraintSet
): boolean {
  const noun = constraints.productNoun;
  if (!noun || !CLARIFIABLE_NOUNS.has(noun)) return false;
  // Already asked (or the shopper is refining/following up on) this same item —
  // don't interrupt a second time in the same thread.
  if (previous?.clarifyingAsked) return false;
  if (previous?.productNoun === noun) return false;
  if (constraints.colors?.length || constraints.styles?.length || constraints.maxPrice) return false;
  if (constraints.brand) return false;
  return true;
}

const MATERIAL_CHIPS: Record<string, string> = {
  saree: "Silk, festive colours, up to ₹5000",
  lehenga: "Silk, festive colours, up to ₹8000",
  gown: "Satin, dark colours, up to ₹4000",
  anarkali: "Georgette, pastel colours, up to ₹3000",
  salwar: "Cotton, pastel colours, up to ₹2000",
};

export function clarifyingQuestion(constraints: ConstraintSet): { reply: string; followUps: string[] } {
  const noun = constraints.productNoun || "item";
  const suggestion = MATERIAL_CHIPS[noun] || "Cotton, everyday colours, up to ₹2000";
  return {
    reply: `To find the best ${noun} for you — what material do you prefer, what colour, and what price range should I stay under?`,
    followUps: [suggestion, `Cotton ${noun}, budget-friendly`, "Just show me options"],
  };
}
