/**
 * Heuristic attribute extraction — pull whatever the shopper already stated out
 * of the raw utterance so we never re-ask for it. Runs before the LLM and is
 * merged with (and takes precedence over) the model's `extractedAttributes` for
 * values it is confident about (budget, colour, size, target user).
 */

import { parseBudget } from "@/lib/domain/shopping/intent";
import { parseColors, parseSizes } from "@/lib/domain/shopping/intent-extras";
import { extractAudience } from "@/lib/domain/taxonomy";
import type { BudgetValue } from "@/lib/domain/product-conversation/types";

const CURRENCY_BY_COUNTRY: Record<string, string> = {
  IN: "INR",
  US: "USD",
  GB: "GBP",
  AE: "AED",
};

export function currencyForCountry(country: string): string {
  return CURRENCY_BY_COUNTRY[country.toUpperCase()] ?? "INR";
}

/**
 * Parse a budget out of any free-typed line — a range ("₹1,000 - ₹3,000",
 * "1500 to 3000"), a cap ("under 3000", "below ₹5,000"), or a soft target
 * ("around 3000"). Exported so the interview's "Other…" answer path gets the
 * same parsing as the opening utterance — otherwise a typed band is stored as a
 * raw string and every downstream `budget.max` check silently no-ops.
 */
export function parseBudgetText(utterance: string, currency: string): BudgetValue | null {
  const text = utterance.toLowerCase();

  // Explicit range: "between 1500 and 3000", "1500-3000", "1,500 to 3,000"
  const range = text.match(
    /(?:between\s*)?(?:₹|rs\.?|inr)?\s*(\d[\d,]*)\s*(?:-|–|to|and)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*)/i
  );
  if (range) {
    const min = Number(range[1].replace(/,/g, ""));
    const max = Number(range[2].replace(/,/g, ""));
    if (Number.isFinite(min) && Number.isFinite(max) && max > min && max <= 100_000_000) {
      return { min, max, currency };
    }
  }

  const parsed = parseBudget(utterance);
  if (parsed?.maxPrice) {
    // "under 3000" -> min 0; "around 3000" -> a soft band
    if (parsed.priceIntent === "around") {
      return {
        min: Math.max(0, Math.round(parsed.maxPrice * 0.7)),
        max: Math.round(parsed.maxPrice * 1.15),
        currency,
      };
    }
    return { min: 0, max: parsed.maxPrice, currency };
  }
  return null;
}

/** @deprecated alias of {@link parseBudgetText}, kept while callers migrate. */
export { parseBudgetText as budgetFromUtterance };

const SHOE_TYPE_RULES: [RegExp, string][] = [
  [/\brunning\b/i, "running"],
  [/\bcasual\b/i, "casual"],
  [/\bformal|oxford|derby|brogue|loafer\b/i, "formal"],
  [/\bsneakers?\b/i, "sneakers"],
  [/\bsports?|training|gym\b/i, "sports"],
];

const OCCASION_RULES: [RegExp, string][] = [
  [/\bwedding|shaadi|bridal|reception\b/i, "wedding"],
  [/\bfestive|diwali|navratri|puja|pooja|eid|onam|pongal\b/i, "festive"],
  [/\bparty|cocktail|sangeet\b/i, "party"],
  [/\boffice|work|formal\b/i, "office"],
  [/\bdaily|everyday|casual\b/i, "daily wear"],
];

const MATERIAL_RULES: [RegExp, string][] = [
  [/\bsilk|kanjivaram|kanchipuram|banarasi\b/i, "silk"],
  [/\bcotton\b/i, "cotton"],
  [/\bgeorgette\b/i, "georgette"],
  [/\bchiffon\b/i, "chiffon"],
  [/\blinen\b/i, "linen"],
  [/\bsatin\b/i, "satin"],
];

const USAGE_RULES: [RegExp, string][] = [
  [/\b(coding|programming|programmer|development|developer|software)\b/i, "programming"],
  [/\b(gaming|game|gamer)\b/i, "gaming"],
  [/\b(photography|camera|photo)\b/i, "photography"],
  [/\b(video|editing|design|render|creator)\b/i, "video & design"],
  [/\b(study|college|student|office|work|productivity)\b/i, "study / office"],
  [/\b(battery|travel|portable|lightweight)\b/i, "travel / light use"],
];

const OS_RULES: [RegExp, string][] = [
  [/\b(ios|iphone|apple)\b/i, "iOS"],
  [/\b(android)\b/i, "Android"],
  [/\b(windows)\b/i, "Windows"],
  [/\b(macos|macbook|mac\b)/i, "macOS"],
  [/\b(linux|ubuntu|chromeos|chromebook)\b/i, "Linux / ChromeOS"],
];

function firstMatch(rules: [RegExp, string][], text: string): string | undefined {
  for (const [pattern, value] of rules) if (pattern.test(text)) return value;
  return undefined;
}

function storageFromText(text: string): string | undefined {
  const m = text.match(/\b(\d{2,4})\s?(gb|tb)\b/i);
  if (!m) return undefined;
  return `${m[1]} ${m[2].toUpperCase()}`;
}

function ramFromText(text: string): string | undefined {
  const m = text.match(/\b(\d{1,2})\s?gb\s?(ram)?\b/i);
  if (m && /ram|memory/i.test(text)) return `${m[1]} GB`;
  return undefined;
}

/**
 * Extract attributes for a known interview category. Only returns keys it is
 * confident about; everything else stays a question.
 */
export function extractAttributes(
  utterance: string,
  category: string | null,
  currency: string
): Record<string, unknown> {
  const text = utterance.toLowerCase();
  const out: Record<string, unknown> = {};

  const budget = parseBudgetText(utterance, currency);
  if (budget) out.budget = budget;

  const colours = parseColors(utterance);
  if (colours.length) out.colour = colours[0];

  const audience = extractAudience(text);

  switch (category) {
    case "shoes": {
      const type = firstMatch(SHOE_TYPE_RULES, text);
      if (type) out.shoeType = type;
      if (audience) out.targetUser = audience;
      else if (/\bkids?|children|boys?|girls?\b/i.test(text)) out.targetUser = "kids";
      else if (/\bunisex\b/i.test(text)) out.targetUser = "unisex";
      const sizes = parseSizes(utterance);
      const uk = text.match(/\buk\s*(?:size\s*)?(\d{1,2})\b/i) || text.match(/\bsize\s*uk\s*(\d{1,2})\b/i);
      if (uk) out.size = `UK ${uk[1]}`;
      else if (sizes.length) out.size = /\buk\b/i.test(text) ? `UK ${sizes[0]}` : sizes[0];
      break;
    }
    case "saree": {
      const occ = firstMatch(OCCASION_RULES, text);
      if (occ) out.occasion = occ;
      const mat = firstMatch(MATERIAL_RULES, text);
      if (mat) out.material = mat;
      if (/\bkanjivaram|kanchipuram\b/i.test(text)) out.style = "Kanjivaram";
      else if (/\bbanarasi\b/i.test(text)) out.style = "Banarasi";
      break;
    }
    case "dress": {
      const occ = firstMatch(OCCASION_RULES, text);
      if (occ) out.occasion = occ;
      if (/\bmaxi\b/i.test(text)) out.dressType = "maxi";
      else if (/\bbodycon\b/i.test(text)) out.dressType = "bodycon";
      else if (/\bparty|cocktail\b/i.test(text)) out.dressType = "party";
      else if (/\bformal\b/i.test(text)) out.dressType = "formal";
      else if (/\bcasual\b/i.test(text)) out.dressType = "casual";
      const sizes = parseSizes(utterance);
      if (sizes.length) out.size = sizes[0];
      const mat = firstMatch(MATERIAL_RULES, text);
      if (mat) out.material = mat;
      break;
    }
    case "phone": {
      const usage = firstMatch(USAGE_RULES, text);
      if (usage) out.primaryUsage = usage;
      const os = firstMatch(OS_RULES, text);
      if (os === "iOS" || os === "Android") out.operatingSystem = os;
      const storage = storageFromText(text);
      if (storage) out.storage = storage;
      const brand = text.match(/\b(apple|samsung|oneplus|google|pixel|nothing|xiaomi|redmi|realme|vivo|oppo|motorola)\b/i);
      if (brand) out.preferredBrand = brand[1].toLowerCase() === "pixel" ? "Google" : capitalise(brand[1]);
      if (/\biphone\b/i.test(text)) {
        out.preferredBrand = "Apple";
        out.operatingSystem = "iOS";
      }
      break;
    }
    case "laptop": {
      const usage = firstMatch(USAGE_RULES, text);
      if (usage) out.primaryUsage = usage;
      const os = firstMatch(OS_RULES, text);
      if (os === "Windows" || os === "macOS" || os === "Linux / ChromeOS") out.operatingSystem = os;
      const storage = storageFromText(text);
      if (storage) out.storage = storage;
      const ram = ramFromText(text);
      if (ram) out.ram = ram;
      const brand = text.match(/\b(apple|dell|hp|lenovo|asus|acer|msi|microsoft)\b/i);
      if (brand) out.preferredBrand = capitalise(brand[1]);
      break;
    }
    case "furniture": {
      const kind = text.match(/\b(sofa|couch|bed|dining table|table|wardrobe|chair|desk|bookshelf|recliner|mattress)\b/i);
      if (kind) out.furnitureType = kind[1] === "couch" ? "sofa" : kind[1];
      if (/\bsmall|compact|studio|1\s?bhk\b/i.test(text)) out.dimensions = "compact";
      const seater = text.match(/\b(\d)\s?seater\b/i);
      if (seater) out.dimensions = `${seater[1]} seater`;
      const room = text.match(/\b(living room|bedroom|dining|study|balcony|hall)\b/i);
      if (room) out.room = room[1];
      const mat = text.match(/\b(solid wood|engineered wood|fabric|leatherette|leather|metal|velvet)\b/i);
      if (mat) out.material = mat[1];
      break;
    }
    case "appliance": {
      const kind = text.match(
        /\b(refrigerator|fridge|washing machine|washer|air conditioner|\bac\b|microwave|dishwasher|water purifier|geyser|chimney|oven)\b/i
      );
      if (kind) out.applianceType = normaliseAppliance(kind[1]);
      const family = text.match(
        /\bfamily of (\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/i
      );
      if (family) {
        const n = wordToNumber(family[1]);
        if (n) {
          out.capacity =
            n <= 2 ? "Small (1-2 people)" : n <= 4 ? "Medium (3-4 people)" : "Large (5+ people)";
        }
      }
      const star = text.match(/\b([345])\s?star\b/i);
      if (star) out.energyRating = `${star[1]} star`;
      const brand = text.match(/\b(lg|samsung|whirlpool|bosch|haier|godrej|voltas|panasonic|ifb)\b/i);
      if (brand) out.brand = brand[1].toUpperCase() === "LG" || brand[1].toUpperCase() === "IFB" ? brand[1].toUpperCase() : capitalise(brand[1]);
      break;
    }
    default:
      break;
  }

  // Audience is worth keeping for every category (incl. unknown ones): "women's
  // formal pants" must not become just "formal pants".
  if (audience && out.targetUser === undefined) out.targetUser = audience;

  return out;
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

function wordToNumber(raw: string): number | undefined {
  const n = Number(raw);
  if (Number.isFinite(n) && n > 0) return n;
  return NUMBER_WORDS[raw.toLowerCase()];
}

function normaliseAppliance(raw: string): string {
  const v = raw.toLowerCase();
  if (v === "fridge") return "Refrigerator";
  if (v === "washer") return "Washing machine";
  if (v === "ac") return "Air conditioner";
  return capitalise(v);
}

/** Parse a `"min-max"` / `"min-"` budget chip value into a BudgetValue. */
export function parseBudgetChoice(value: string, currency: string): BudgetValue | null {
  const m = value.match(/^(\d+)-(\d*)$/);
  if (!m) return null;
  const min = Number(m[1]);
  const max = m[2] ? Number(m[2]) : Number.MAX_SAFE_INTEGER;
  if (!Number.isFinite(min)) return null;
  return { min, max, currency };
}
