/**
 * Category → attribute requirements for the requirement-collection interview.
 *
 * `required` is also the *priority order* the fallback question selector walks:
 * compatibility/usability first, then budget, then type/use, then size, then
 * style. Unknown categories get their schema from the LLM at runtime (validated
 * before use).
 */

export type CategorySchema = {
  /** Ask these before searching, in this order. */
  required: string[];
  /** Ask only if there's still question budget and they materially help. */
  optional: string[];
  /** Attributes that gate whether the product is usable — allowed to exceed the
   * default question cap by one when still missing. */
  compatibilityCritical?: string[];
};

export const categoryAttributes: Record<string, CategorySchema> = {
  shoes: {
    required: ["shoeType", "targetUser", "size", "budget"],
    optional: ["colour", "brand", "purpose"],
    compatibilityCritical: ["size"],
  },
  saree: {
    required: ["occasion", "material", "budget"],
    optional: ["colour", "style", "region", "brand"],
  },
  dress: {
    required: ["dressType", "occasion", "size", "budget"],
    optional: ["colour", "material", "fit", "brand"],
    compatibilityCritical: ["size"],
  },
  phone: {
    required: ["budget", "primaryUsage"],
    optional: ["preferredBrand", "operatingSystem", "storage", "cameraPriority"],
  },
  laptop: {
    required: ["budget", "primaryUsage"],
    optional: ["operatingSystem", "screenSize", "ram", "storage", "preferredBrand"],
  },
  furniture: {
    required: ["furnitureType", "dimensions", "budget"],
    optional: ["material", "colour", "room", "assemblyRequirement"],
    compatibilityCritical: ["dimensions"],
  },
  appliance: {
    required: ["applianceType", "budget"],
    optional: ["capacity", "energyRating", "brand", "dimensions"],
  },
};

/** Known category keys (unknown categories fall through to the LLM). */
export const KNOWN_CATEGORIES = Object.keys(categoryAttributes);

export function getCategorySchema(category: string | null | undefined): CategorySchema | null {
  if (!category) return null;
  return categoryAttributes[category] ?? null;
}

/** Default maximum questions before we force a search. */
export const MAX_QUESTIONS = 4;
/** Hard ceiling when a compatibility-critical attribute is still missing. */
export const MAX_QUESTIONS_HARD = 5;

/**
 * Human-readable attribute names for prompts and the preference summary.
 * Anything not listed is title-cased from the key.
 */
export const ATTRIBUTE_LABELS: Record<string, string> = {
  shoeType: "Type",
  targetUser: "For",
  size: "Size",
  budget: "Budget",
  colour: "Colour",
  purpose: "Purpose",
  occasion: "Occasion",
  material: "Material",
  style: "Style",
  region: "Region",
  dressType: "Dress type",
  fit: "Fit",
  primaryUsage: "Main use",
  preferredBrand: "Brand",
  operatingSystem: "OS",
  storage: "Storage",
  cameraPriority: "Camera priority",
  screenSize: "Screen size",
  ram: "RAM",
  furnitureType: "Type",
  dimensions: "Dimensions",
  room: "Room",
  assemblyRequirement: "Assembly",
  applianceType: "Type",
  capacity: "Capacity",
  energyRating: "Energy rating",
  brand: "Brand",
  keywords: "Also",
};

export function attributeLabel(attribute: string): string {
  return (
    ATTRIBUTE_LABELS[attribute] ??
    attribute.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase())
  );
}
