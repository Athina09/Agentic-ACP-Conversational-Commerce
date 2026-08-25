import {
  extractAudience,
  extractBrand,
  extractProductNoun,
  extractSearchQuery,
  looksLikeFootwear,
  queryTokens,
} from "@/lib/agent/search-query";
import {
  daysUntil,
  looksLikeDeliveryFollowUp,
  parseDeliverByDate,
  toIsoDay,
} from "@/lib/agent/delivery";
import { completeChat, stripJsonFences } from "@/lib/chat/llm-client";

export type PriceIntent = "cap" | "around";

export interface ConstraintSet {
  searchQuery: string;
  productNoun?: string;
  audience?: "women" | "men";
  category?: string;
  brand?: string;
  maxPrice?: number;
  /** cap = under/max; around = "for 5000" / around — spend near that amount, not cheapest. */
  priceIntent?: PriceIntent;
  occasion?: string;
  useCase?: string;
  maxDeliveryDays?: number;
  deliverBy?: string;
  preferredMerchant?: string;
  compatibility?: string[];
  rawUtterance: string;
}

export function budgetCeiling(constraints: ConstraintSet): number | undefined {
  if (!constraints.maxPrice) return undefined;
  return constraints.priceIntent === "around"
    ? Math.round(constraints.maxPrice * 1.15)
    : constraints.maxPrice;
}

export function budgetFloor(constraints: ConstraintSet): number | undefined {
  if (!constraints.maxPrice || constraints.priceIntent !== "around") return undefined;
  return Math.max(1, Math.round(constraints.maxPrice * 0.45));
}

export function priceFitScore(price: number, constraints: ConstraintSet): number {
  const target = constraints.maxPrice;
  if (!target || target <= 0) return 0;
  if (constraints.priceIntent === "around") {
    const ratio = price / target;
    if (ratio < 0.35) return -40 + Math.round(ratio * 80);
    if (ratio > 1.25) return -18;
    const dist = Math.abs(price - target) / target;
    return Math.round(32 - dist * 50);
  }
  if (price <= target) return 14;
  return -Math.min(40, Math.floor((price - target) / 80));
}

function parseSpokenNumber(raw: string): number | undefined {
  const val = parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(val) || val <= 0) return undefined;
  return val;
}

function parseBudget(utterance: string): { maxPrice: number; priceIntent: PriceIntent } | undefined {
  const text = utterance
    .toLowerCase()
    .replace(/rup+e*s+/g, "rupees")
    .replace(/₹/g, " rs ");

  const asRupees = (n: number, isK: boolean) => {
    const rupees = Math.round(isK ? n * 1000 : n);
    if (rupees < 50 || rupees > 10_000_000) return undefined;
    return rupees;
  };

  const kCap = text.match(
    /(?:under|below|less than|max|budget of|within)\s*(?:rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*k\b/i
  );
  if (kCap) {
    const rupees = asRupees(parseSpokenNumber(kCap[1]) ?? 0, true);
    if (rupees) return { maxPrice: rupees, priceIntent: "cap" };
  }

  const kAround = text.match(
    /(?:around|about|near|approx(?:imately)?|for|at)\s*(?:rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*k\b/i
  );
  if (kAround) {
    const rupees = asRupees(parseSpokenNumber(kAround[1]) ?? 0, true);
    if (rupees) return { maxPrice: rupees, priceIntent: "around" };
  }

  const cap = text.match(
    /(?:under|below|less than|max|budget of|within)\s*(?:rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\b/i
  );
  if (cap) {
    const rupees = asRupees(parseSpokenNumber(cap[1]) ?? 0, false);
    if (rupees) return { maxPrice: rupees, priceIntent: "cap" };
  }

  const around = text.match(
    /(?:around|about|near|approx(?:imately)?|for|at)\s*(?:rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:rs|inr|rupees)?\b/i
  );
  if (around) {
    const rupees = asRupees(parseSpokenNumber(around[1]) ?? 0, false);
    if (rupees) return { maxPrice: rupees, priceIntent: "around" };
  }

  const labeled =
    text.match(/(?:rs\.?|inr)\s*(\d[\d,]*(?:\.\d+)?)\b/i) ||
    text.match(/\b(\d[\d,]*(?:\.\d+)?)\s*(?:rs|inr|rupees)\b/i);
  if (labeled) {
    const rupees = asRupees(parseSpokenNumber(labeled[1]) ?? 0, false);
    if (rupees) return { maxPrice: rupees, priceIntent: "around" };
  }

  return undefined;
}

const GROCERY =
  /(milk|atta|dal|rice|grocery|groceries|bread|egg|curd|dahi|paneer|oil|ghee|sugar|salt|tea|coffee|biscuit|snack|vegetable|fruit|onion|tomato|potato|pepper|spice|spices|masala|paste|ginger|garlic|chilli|chili|turmeric)/i;
const BEAUTY = /(lipstick|serum|makeup|perfume|sunscreen|skincare|moisturizer|shampoo|beauty|nykaa)/i;
const ETHNIC = /(kurta|kurti|kurtis|saree|sari|lehenga|sherwani|ethnic|dupatta|salwar)/i;
const JEWELLERY = /(jhumka|earring|jewellery|jewelry|necklace)/i;
const FOOTWEAR =
  /(shoe|footwear|boot|oxford|derby|sneaker|loafer|flip-flop|flipflop|hiker|slipper|chappal|kolhapuri|mojari|sandal|bellies|belly|lace[- ]?up)/i;
const OUTERWEAR = /(jacket|blazer|hoodie|outerwear|coat|poncho)/i;
const ACCESSORIES = /(watch|sock|daypack|backpack|tie|umbrella|accessory|accessories)/i;
const CLOTHING = /(tee|t-shirt|shirt|jeans|pant|chino|trouser|clothing|apparel|formals|dress)/i;

function inferCategory(text: string): string | undefined {
  if (GROCERY.test(text)) return "grocery";
  if (BEAUTY.test(text)) return "beauty";
  if (looksLikeFootwear(text) || FOOTWEAR.test(text)) return "footwear";
  if (ETHNIC.test(text) && !/\b(bodycon|dress)\b/i.test(text)) return "ethnic";
  if (JEWELLERY.test(text)) return "jewellery";
  if (OUTERWEAR.test(text)) return "outerwear";
  if (ACCESSORIES.test(text)) return "accessories";
  if (CLOTHING.test(text)) return "clothing";
  return undefined;
}

function normalizeCategory(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const value = raw.toLowerCase().trim();
  if (["grocery", "groceries", "food"].includes(value)) return "grocery";
  if (["beauty", "skincare", "makeup"].includes(value)) return "beauty";
  if (["ethnic", "festive wear"].includes(value)) return "ethnic";
  if (["jewellery", "jewelry"].includes(value)) return "jewellery";
  if (["footwear", "shoes", "shoe"].includes(value)) return "footwear";
  if (["outerwear"].includes(value)) return "outerwear";
  if (["accessories", "accessory"].includes(value)) return "accessories";
  if (["clothing", "apparel", "fashion", "clothes"].includes(value)) return "clothing";
  if (["shopping", "general"].includes(value)) return "shopping";
  return value;
}

function extractPreferredMerchant(text: string): string | undefined {
  const match =
    text.match(
      /\b(?:from|on|in|at)\s+(amazon|flipkart|myntra|nykaa|zepto|blinkit|instamart|swiggy|bigbasket|jiomart|dmart|minutes)\b/i
    ) ||
    text.match(/\b(amazon|flipkart|myntra|nykaa|zepto|blinkit|instamart|swiggy|bigbasket|jiomart|dmart|minutes)\b/i);
  if (!match) return undefined;
  const names: Record<string, string> = {
    amazon: "Amazon",
    flipkart: "Flipkart",
    myntra: "Myntra",
    nykaa: "Nykaa",
    zepto: "Zepto",
    blinkit: "BlinkIt",
    instamart: "Swiggy",
    swiggy: "Swiggy",
    bigbasket: "BigBasket",
    jiomart: "JioMart",
    dmart: "DMart",
    minutes: "Minutes",
  };
  return names[match[1].toLowerCase()];
}

/**
 * ACP discover step: turn a buyer sentence into catalog search constraints.
 * Product binding happens after live search — that is what keeps recommendations on-intent.
 */
export async function parseIntent(
  utterance: string,
  previous?: ConstraintSet
): Promise<ConstraintSet> {
  const next = parseIntentHeuristic(utterance);
  if (!previous) {
    if (next.preferredMerchant && !next.searchQuery.trim()) {
      next.searchQuery = "groceries";
      next.category = next.category || "grocery";
    }
    return next;
  }
  return mergeFollowUp(previous, next, utterance);
}

function isFollowUp(utterance: string, next: ConstraintSet, previous: ConstraintSet): boolean {
  const text = utterance.toLowerCase();
  if (
    /\b(cheaper|sasta|lower|another|more|instead|cod|first|same|again|that one|this one|those|the other|compare|pros|cons|suits me|suit me|better|faster|fastest|delivery|deliver|arrive)\b/.test(
      text
    )
  ) {
    return !/\b(party|parties|wedding|sangeet|interview|diwali|shaadi)\b/.test(text);
  }
  if (
    looksLikeDeliveryFollowUp(utterance) ||
    /\b(delivery|deliver|arrive)\b/.test(text)
  ) {
    return true;
  }
  if (next.productNoun && previous.productNoun && next.productNoun !== previous.productNoun) {
    return false;
  }
  if (next.category && previous.category && next.category !== previous.category) {
    return false;
  }
  if (looksLikeFootwear(utterance) || /\b(shoes?|oxfords?|footwear|milk|kurti|kurta|saree)\b/.test(text)) {
    return false;
  }
  if (next.brand && previous.brand && next.brand !== previous.brand) {
    return false;
  }
  return !next.productNoun || utterance.trim().split(/\s+/).length <= 5;
}

export function mergeFollowUp(
  previous: ConstraintSet,
  next: ConstraintSet,
  utterance: string
): ConstraintSet {
  if (!isFollowUp(utterance, next, previous)) return next;

  const text = utterance.toLowerCase();
  let maxPrice = next.maxPrice ?? previous.maxPrice;
  let priceIntent = next.maxPrice ? next.priceIntent : previous.priceIntent;
  if (/\b(cheaper|sasta|lower)\b/.test(text)) {
    const base = previous.maxPrice ?? next.maxPrice ?? 800;
    maxPrice = Math.max(99, Math.round(base * 0.7));
    priceIntent = "cap";
  }

  const productNoun = next.productNoun ?? previous.productNoun;
  const audience = next.audience ?? previous.audience;
  const brand = next.brand ?? previous.brand;
  const seen = new Set(queryTokens(previous.searchQuery));
  if (productNoun) seen.add(productNoun);
  if (audience) seen.add(audience);
  if (brand) seen.add(brand);
  const FOLLOW_NOISE = new Set([
    "faster",
    "fastest",
    "amazon",
    "flipkart",
    "myntra",
    "nykaa",
    "zepto",
    "blinkit",
    "need",
    "delivery",
    "deliver",
    "august",
    "aug",
    "january",
    "february",
    "march",
    "april",
    "june",
    "july",
    "september",
    "october",
    "november",
    "december",
  ]);
  const extraTokens = queryTokens(next.searchQuery).filter(
    (token) => !seen.has(token) && !FOLLOW_NOISE.has(token) && !/^\d+$/.test(token)
  );
  const searchQuery = extraTokens.length
    ? `${previous.searchQuery} ${extraTokens.join(" ")}`.trim()
    : previous.searchQuery;

  return {
    ...previous,
    audience,
    brand,
    productNoun,
    category: next.category ?? previous.category,
    occasion: next.occasion ?? previous.occasion,
    maxPrice,
    priceIntent,
    maxDeliveryDays: next.maxDeliveryDays ?? previous.maxDeliveryDays,
    deliverBy: next.deliverBy ?? previous.deliverBy,
    preferredMerchant: next.preferredMerchant ?? previous.preferredMerchant,
    compatibility: next.compatibility ?? previous.compatibility,
    rawUtterance: `${previous.rawUtterance}; ${utterance}`,
    searchQuery,
  };
}

export function parseIntentHeuristic(utterance: string): ConstraintSet {
  const text = utterance.toLowerCase();
  const constraints: ConstraintSet = {
    rawUtterance: utterance,
    searchQuery: extractSearchQuery(utterance),
  };

  const budget = parseBudget(utterance);
  if (budget) {
    constraints.maxPrice = budget.maxPrice;
    constraints.priceIntent = budget.priceIntent;
  }

  constraints.category = inferCategory(text);
  constraints.brand = extractBrand(text);
  constraints.audience = extractAudience(text);
  constraints.productNoun = extractProductNoun(constraints.searchQuery);
  constraints.preferredMerchant = extractPreferredMerchant(text);
  if (constraints.productNoun === "saree" && !constraints.audience) {
    constraints.audience = "women";
  }
  if (looksLikeFootwear(utterance)) {
    constraints.category = "footwear";
    constraints.productNoun = "shoes";
    if (!/\bshoes?\b/i.test(constraints.searchQuery)) {
      constraints.searchQuery = `shoes ${constraints.searchQuery}`.trim();
    }
  }

  const spokenNoun = /\bkurtis?\b/.test(text)
    ? text.includes("kurti")
      ? "kurti"
      : "kurta"
    : constraints.productNoun;
  const extras = queryTokens(constraints.searchQuery).filter((token) => {
    if (token === constraints.brand) return false;
    if (token === constraints.audience) return false;
    if (token === spokenNoun || token === constraints.productNoun) return false;
    if (token === "kurti" || token === "kurta" || token === "kurtis") return false;
    return true;
  });
  const rebuilt = [constraints.audience, constraints.brand, ...extras, spokenNoun]
    .filter((part): part is string => Boolean(part))
    .join(" ");
  if (rebuilt && spokenNoun) constraints.searchQuery = rebuilt;

  if (/(interview|job interview|panel|placement)/i.test(text)) {
    constraints.occasion = "interview";
  } else if (/(diwali|deepavali|festive|navratri|eid|puja|pooja|durga|part+y|parties|club|night out)/i.test(text)) {
    constraints.occasion = "festive";
  } else if (/(trek|trekking|hike|hiking|trail)/i.test(text)) {
    constraints.occasion = "trek";
  } else if (/(rain|rainy|monsoon|shower|downpour)/i.test(text)) {
    constraints.occasion = "monsoon";
  } else if (/(office|work|desk|corporate)/i.test(text)) {
    constraints.occasion = "office";
  } else if (/(formal|formals|black-tie|black tie)/i.test(text)) {
    constraints.occasion = "formal";
  } else if (/(college|campus|hostel)/i.test(text)) {
    constraints.occasion = "college";
  } else if (/(beach|pool)/i.test(text)) {
    constraints.occasion = "beach";
  } else if (/(wedding|sangeet|reception)/i.test(text)) {
    constraints.occasion = "wedding";
  } else if (/(casual|weekend)/i.test(text)) {
    constraints.occasion = "casual";
  } else if (/(outdoor)/i.test(text)) {
    constraints.occasion = "outdoor";
  }

  if (constraints.occasion && constraints.category) {
    constraints.useCase = `${constraints.occasion} ${constraints.category}`;
  } else if (constraints.occasion) {
    constraints.useCase = `${constraints.occasion} use`;
  }

  if (/\b(aaj|same day)\b/i.test(text)) {
    constraints.maxDeliveryDays = 1;
  } else if (/\b(?:in|within)\s*(?:a|1|one)\s*days?\b/.test(text)) {
    constraints.maxDeliveryDays = 1;
  } else if (/\b(kal tak|kal|tomorrow|next[- ]day)\b/i.test(text)) {
    constraints.maxDeliveryDays = 1;
  } else if (/(urgent|asap|fast|quick|express|immediately|soon)/i.test(text)) {
    const daysMatch = text.match(/(?:within|in|under)\s*(\d+)\s*day/i);
    constraints.maxDeliveryDays = daysMatch ? parseInt(daysMatch[1], 10) : 1;
  }

  const deliverBy = parseDeliverByDate(utterance);
  if (deliverBy) {
    constraints.deliverBy = toIsoDay(deliverBy);
    const days = daysUntil(deliverBy);
    constraints.maxDeliveryDays = days < 1 ? 1 : days;
  }

  const compatibilities: string[] = [];
  const featureKeywords = [
    "waterproof",
    "water-resistant",
    "water resistant",
    "packable",
    "lightweight",
    "breathable",
    "leather",
    "cotton",
    "quick-dry",
    "quick dry",
    "fleece",
    "stretch",
    "windproof",
    "cap-toe",
    "cap toe",
    "merino",
  ];
  for (const kw of featureKeywords) {
    if (text.includes(kw)) {
      compatibilities.push(kw.replace(/\s+/g, "-"));
    }
  }
  if (compatibilities.length > 0) {
    constraints.compatibility = Array.from(new Set(compatibilities));
  }

  return constraints;
}

export function mergeIntent(heuristic: ConstraintSet, llm: ConstraintSet): ConstraintSet {
  const searchQuery = llm.searchQuery || heuristic.searchQuery;
  return {
    rawUtterance: heuristic.rawUtterance,
    searchQuery,
    productNoun: extractProductNoun(searchQuery) || heuristic.productNoun || llm.productNoun,
    category: heuristic.category ?? llm.category,
    brand: heuristic.brand || llm.brand,
    maxPrice: heuristic.maxPrice ?? llm.maxPrice,
    priceIntent: heuristic.priceIntent ?? llm.priceIntent,
    occasion: heuristic.occasion ?? llm.occasion,
    useCase: llm.useCase || heuristic.useCase,
    maxDeliveryDays: heuristic.maxDeliveryDays ?? llm.maxDeliveryDays,
    deliverBy: heuristic.deliverBy ?? llm.deliverBy,
    preferredMerchant: heuristic.preferredMerchant ?? llm.preferredMerchant,
    compatibility: heuristic.compatibility ?? llm.compatibility,
  };
}

export async function parseIntentWithLLM(utterance: string, apiKey: string): Promise<ConstraintSet | null> {
  const prompt = `You parse buyer intent for an ACP shopping agent in India (INR, GST-inclusive).
The next step is a live catalog search (QuickCommerce / UCP catalog.search). Return keywords a store search box would accept.

User query: "${utterance}"

Return ONLY JSON:
- searchQuery: 1-6 product keywords. No budget, city, delivery, or "I need". Examples: "milk", "amul milk", "cotton kurta", "formal shoes"
- productNoun: the item type only, e.g. milk, kurta, shoes
- category: grocery | beauty | clothing | ethnic | footwear | jewellery | accessories | outerwear | shopping | null
- brand: string or null. Use it when the shopper named a brand.
- maxPrice: number in rupees or null. "for 5000 rupees", "around 5000", "₹5000" count as a spend target.
- priceIntent: "cap" if they said under/below/max/within; "around" if they said for/around/about/at a price; else null
- occasion: string or null
- useCase: string or null
- maxDeliveryDays: number or null
- compatibility: string[] or null`;

  try {
    const content = await completeChat({
      apiKey,
      timeoutMs: 8000,
      json: true,
      temperature: 0,
      messages: [{ role: "user", content: prompt }],
    });
    if (!content) return null;

    const parsed = JSON.parse(stripJsonFences(content)) as Record<string, unknown>;
    const searchQuery =
      typeof parsed.searchQuery === "string" ? extractSearchQuery(parsed.searchQuery) : extractSearchQuery(utterance);

    return {
      rawUtterance: utterance,
      searchQuery,
      productNoun:
        typeof parsed.productNoun === "string" ? extractProductNoun(parsed.productNoun) : undefined,
      category: normalizeCategory(typeof parsed.category === "string" ? parsed.category : null),
      brand: typeof parsed.brand === "string" && parsed.brand.trim() ? parsed.brand.trim() : undefined,
      maxPrice: typeof parsed.maxPrice === "number" && parsed.maxPrice > 0 ? parsed.maxPrice : undefined,
      priceIntent:
        parsed.priceIntent === "cap" || parsed.priceIntent === "around" ? parsed.priceIntent : undefined,
      occasion: typeof parsed.occasion === "string" ? parsed.occasion : undefined,
      useCase: typeof parsed.useCase === "string" ? parsed.useCase : undefined,
      maxDeliveryDays:
        typeof parsed.maxDeliveryDays === "number" ? parsed.maxDeliveryDays : undefined,
      compatibility: Array.isArray(parsed.compatibility)
        ? parsed.compatibility.filter((item): item is string => typeof item === "string")
        : undefined,
    };
  } catch {
    return null;
  }
}
