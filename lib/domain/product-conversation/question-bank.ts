/**
 * Static question text + tappable choices per category/attribute.
 *
 * Used directly by the LLM-free fallback, and merged with LLM output so that a
 * model that returns a valid attribute but weak choices still shows good chips.
 */

import type { AttributeQuestion, QuestionChoice } from "@/lib/domain/product-conversation/types";
import { attributeLabel } from "@/lib/domain/product-conversation/category-schemas";

type QuestionSpec = {
  text: string;
  choices: string[] | QuestionChoice[];
  allowCustomAnswer?: boolean;
  allowNoPreference?: boolean;
};

function toChoices(choices: string[] | QuestionChoice[]): QuestionChoice[] {
  return choices.map((choice) =>
    typeof choice === "string"
      ? { label: choice, value: choice.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") }
      : choice
  );
}

const BUDGET_INR: QuestionChoice[] = [
  { label: "Under ₹1,500", value: "0-1500" },
  { label: "₹1,500–₹3,000", value: "1500-3000" },
  { label: "₹3,000–₹5,000", value: "3000-5000" },
  { label: "Above ₹5,000", value: "5000-" },
];

const BUDGET_PHONE: QuestionChoice[] = [
  { label: "Under ₹15,000", value: "0-15000" },
  { label: "₹15,000–₹30,000", value: "15000-30000" },
  { label: "₹30,000–₹60,000", value: "30000-60000" },
  { label: "Above ₹60,000", value: "60000-" },
];

const BUDGET_LAPTOP: QuestionChoice[] = [
  { label: "Under ₹40,000", value: "0-40000" },
  { label: "₹40,000–₹70,000", value: "40000-70000" },
  { label: "₹70,000–₹1,00,000", value: "70000-100000" },
  { label: "Above ₹1,00,000", value: "100000-" },
];

const BUDGET_FURNITURE: QuestionChoice[] = [
  { label: "Under ₹10,000", value: "0-10000" },
  { label: "₹10,000–₹25,000", value: "10000-25000" },
  { label: "₹25,000–₹50,000", value: "25000-50000" },
  { label: "Above ₹50,000", value: "50000-" },
];

const BUDGET_APPLIANCE: QuestionChoice[] = [
  { label: "Under ₹15,000", value: "0-15000" },
  { label: "₹15,000–₹30,000", value: "15000-30000" },
  { label: "₹30,000–₹50,000", value: "30000-50000" },
  { label: "Above ₹50,000", value: "50000-" },
];

const SHOE_SIZES: QuestionChoice[] = ["UK 6", "UK 7", "UK 8", "UK 9", "UK 10"].map((s) => ({
  label: s,
  value: s,
}));

const CLOTHING_SIZES: QuestionChoice[] = ["XS", "S", "M", "L", "XL", "XXL"].map((s) => ({
  label: s,
  value: s,
}));

export const QUESTION_BANK: Record<string, Record<string, QuestionSpec>> = {
  shoes: {
    shoeType: {
      text: "What type of shoes are you looking for?",
      choices: ["Running", "Casual", "Formal", "Sneakers", "Sports"],
      allowNoPreference: true,
    },
    targetUser: {
      text: "Who are the shoes for?",
      choices: ["Men", "Women", "Kids", "Unisex"],
      allowNoPreference: true,
    },
    size: {
      text: "What size do you need?",
      choices: SHOE_SIZES,
      allowCustomAnswer: true,
    },
    budget: { text: "What's your budget?", choices: BUDGET_INR, allowNoPreference: true },
    colour: {
      text: "Any colour preference?",
      choices: ["Black", "White", "Blue", "Grey", "Brown"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    brand: {
      text: "Any preferred brand?",
      choices: ["Nike", "Adidas", "Puma", "Campus", "Skechers"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    purpose: {
      text: "What will you mainly use them for?",
      choices: ["Daily wear", "Gym / workout", "Office", "Travel", "Outdoor"],
      allowNoPreference: true,
    },
  },
  saree: {
    occasion: {
      text: "What's the occasion?",
      choices: ["Wedding", "Festive", "Party", "Office", "Daily wear"],
      allowNoPreference: true,
    },
    material: {
      text: "Which material do you prefer?",
      choices: ["Silk", "Cotton", "Georgette", "Chiffon", "Linen"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    budget: { text: "What price range should I stay under?", choices: BUDGET_INR, allowNoPreference: true },
    colour: {
      text: "Any colour in mind?",
      choices: ["Red", "Blue", "Green", "Gold", "Pastel"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    style: {
      text: "Any particular style?",
      choices: ["Kanjivaram", "Banarasi", "Bandhani", "Plain", "Printed"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    region: {
      text: "A regional weave you like?",
      choices: ["South Indian", "Banarasi", "Bengali", "Rajasthani"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    brand: {
      text: "Any preferred brand or store?",
      choices: ["Nalli", "Fabindia", "Kalyan Silks", "Soch"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
  },
  dress: {
    dressType: {
      text: "What type of dress?",
      choices: ["Casual", "Party", "Formal", "Maxi", "Bodycon"],
      allowNoPreference: true,
    },
    occasion: {
      text: "What's the occasion?",
      choices: ["Everyday", "Party", "Work", "Wedding guest", "Vacation"],
      allowNoPreference: true,
    },
    size: { text: "What's your size?", choices: CLOTHING_SIZES, allowCustomAnswer: true },
    budget: { text: "What's your budget?", choices: BUDGET_INR, allowNoPreference: true },
    colour: {
      text: "Any colour preference?",
      choices: ["Black", "Red", "Blue", "White", "Floral"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    material: {
      text: "Any fabric preference?",
      choices: ["Cotton", "Georgette", "Satin", "Linen", "Chiffon"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    fit: {
      text: "What fit do you like?",
      choices: ["Regular", "Slim", "A-line", "Relaxed"],
      allowNoPreference: true,
    },
    brand: {
      text: "Any preferred brand?",
      choices: ["Zara", "H&M", "ONLY", "Vero Moda", "Max"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
  },
  phone: {
    budget: { text: "What's your budget?", choices: BUDGET_PHONE, allowNoPreference: true },
    primaryUsage: {
      text: "What will you mainly use it for?",
      choices: ["Everyday use", "Photography", "Gaming", "Work / productivity", "Long battery life"],
      allowNoPreference: true,
    },
    preferredBrand: {
      text: "Any preferred brand?",
      choices: ["Apple", "Samsung", "OnePlus", "Google", "Nothing"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    operatingSystem: {
      text: "Android or iOS?",
      choices: ["Android", "iOS"],
      allowNoPreference: true,
    },
    storage: {
      text: "How much storage do you need?",
      choices: ["64 GB", "128 GB", "256 GB", "512 GB or more"],
      allowNoPreference: true,
    },
    cameraPriority: {
      text: "How important is the camera?",
      choices: ["Very important", "Somewhat", "Not a priority"],
      allowNoPreference: true,
    },
  },
  laptop: {
    budget: { text: "What's your budget?", choices: BUDGET_LAPTOP, allowNoPreference: true },
    primaryUsage: {
      text: "What will you mainly use it for?",
      choices: ["Programming / development", "Study / office", "Video & design", "Gaming", "Travel / light use"],
      allowNoPreference: true,
    },
    operatingSystem: {
      text: "Any OS preference?",
      choices: ["Windows", "macOS", "Linux / ChromeOS"],
      allowNoPreference: true,
    },
    screenSize: {
      text: "Preferred screen size?",
      choices: ['13"', '14"', '15.6"', '16" or larger'],
      allowNoPreference: true,
    },
    ram: {
      text: "How much RAM do you need?",
      choices: ["8 GB", "16 GB", "32 GB or more"],
      allowNoPreference: true,
    },
    storage: {
      text: "How much storage?",
      choices: ["256 GB SSD", "512 GB SSD", "1 TB SSD or more"],
      allowNoPreference: true,
    },
    preferredBrand: {
      text: "Any preferred brand?",
      choices: ["Apple", "Dell", "HP", "Lenovo", "ASUS"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
  },
  furniture: {
    furnitureType: {
      text: "What piece of furniture?",
      choices: ["Sofa", "Bed", "Dining table", "Wardrobe", "Chair"],
      allowCustomAnswer: true,
    },
    dimensions: {
      text: "What size or space do you have?",
      choices: ["Compact / 1-2 seater", "Medium / 3 seater", "Large / 5+ seater", "I'll measure"],
      allowCustomAnswer: true,
    },
    budget: { text: "What's your budget?", choices: BUDGET_FURNITURE, allowNoPreference: true },
    material: {
      text: "Any material preference?",
      choices: ["Solid wood", "Engineered wood", "Fabric", "Leatherette", "Metal"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    colour: {
      text: "Any colour / finish?",
      choices: ["Walnut", "Oak", "Grey", "Beige", "Black"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    room: {
      text: "Which room is it for?",
      choices: ["Living room", "Bedroom", "Dining", "Study", "Balcony"],
      allowNoPreference: true,
    },
    assemblyRequirement: {
      text: "Assembly preference?",
      choices: ["Pre-assembled", "DIY is fine", "Need installation"],
      allowNoPreference: true,
    },
  },
  appliance: {
    applianceType: {
      text: "Which appliance?",
      choices: ["Refrigerator", "Washing machine", "Air conditioner", "Microwave", "Dishwasher"],
      allowCustomAnswer: true,
    },
    budget: { text: "What's your budget?", choices: BUDGET_APPLIANCE, allowNoPreference: true },
    capacity: {
      text: "What capacity do you need?",
      choices: ["Small (1-2 people)", "Medium (3-4 people)", "Large (5+ people)"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    energyRating: {
      text: "Energy rating preference?",
      choices: ["5 star", "4 star", "3 star", "No preference"],
      allowNoPreference: true,
    },
    brand: {
      text: "Any preferred brand?",
      choices: ["LG", "Samsung", "Whirlpool", "Bosch", "Haier"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
    dimensions: {
      text: "Any space constraints?",
      choices: ["Fits a small kitchen", "Standard", "Large / no constraint"],
      allowCustomAnswer: true,
      allowNoPreference: true,
    },
  },
};

/** Budget chip sets by category, for building a budget question anywhere. */
export function budgetChoicesFor(category: string | null): QuestionChoice[] {
  switch (category) {
    case "phone":
      return BUDGET_PHONE;
    case "laptop":
      return BUDGET_LAPTOP;
    case "furniture":
      return BUDGET_FURNITURE;
    case "appliance":
      return BUDGET_APPLIANCE;
    default:
      return BUDGET_INR;
  }
}

/**
 * Build a question for a known category/attribute. Returns null when there is no
 * bank entry (caller then asks the LLM or builds a generic text question).
 */
export function bankQuestion(category: string | null, attribute: string): AttributeQuestion | null {
  const spec = category ? QUESTION_BANK[category]?.[attribute] : undefined;
  if (!spec) return null;
  return {
    attribute,
    text: spec.text,
    choices: toChoices(spec.choices),
    allowCustomAnswer: spec.allowCustomAnswer ?? false,
    allowNoPreference: spec.allowNoPreference ?? false,
  };
}

/** Generic fallback question when nothing else is available. */
export function genericQuestion(attribute: string): AttributeQuestion {
  return {
    attribute,
    text: `What ${attributeLabel(attribute).toLowerCase()} would you like?`,
    choices: [],
    allowCustomAnswer: true,
    allowNoPreference: true,
  };
}
