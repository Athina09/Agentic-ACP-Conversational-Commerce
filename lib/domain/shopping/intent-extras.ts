import { BRANDS } from "@/lib/domain/taxonomy";
import type { ShopPersona, ShopSortBy } from "@/lib/domain/shopping/intent";

const COLOR_ALIASES: Record<string, string[]> = {
  black: ["black", "karuppu", "kaala", "kala", "kaali"],
  white: ["white", "vellai", "safed"],
  red: ["red", "sivappu", "lal"],
  blue: ["blue", "neelam", "neela"],
  brown: ["brown", "coffee"],
  grey: ["grey", "gray", "saambal"],
  green: ["green", "pachai"],
  pink: ["pink"],
  navy: ["navy"],
  beige: ["beige", "cream"],
};

export function parseRequestedCount(utterance: string): number | undefined {
  const text = utterance.toLowerCase();
  const patterns = [
    /\btop\s+(\d{1,2})\b/i,
    /\bbest\s+(\d{1,2})\b/i,
    /\b(\d{1,2})\s+(?:best|top)\b/i,
    /\b(?:give|show|find|get|kudu|do)\s+(?:me\s+)?(\d{1,2})\b/i,
    /\b(\d{1,2})\s+(?:options|picks|items|products|shoes|laptops)\b/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const n = Number(match[1]);
    if (Number.isInteger(n) && n >= 2 && n <= 20) return n;
  }
  return undefined;
}

export const STYLE_WORDS = [
  "elegant",
  "flashy",
  "subtle",
  "minimal",
  "classy",
  "formal",
  "casual",
  "festive",
  "cotton",
  "silk",
  "linen",
  "leather",
  "printed",
  "plain",
  "bodycon",
];

export function parseStyles(utterance: string): string[] {
  const text = utterance.toLowerCase();
  return STYLE_WORDS.filter((style) => new RegExp(`\\b${style}\\b`, "i").test(text));
}

export function parseSizes(utterance: string): string[] {
  const text = utterance.toLowerCase();
  const found: string[] = [];
  const labeled = text.matchAll(
    /\b(?:size|uk|us)\s*(xxs|xs|s|m|l|xl|xxl|xxxl|2xl|3xl|\d{1,2}(?:\.\d)?)\b/gi
  );
  for (const match of labeled) found.push(match[1].toLowerCase());
  const named = text.matchAll(/\b(xxs|xs|xxl|xxxl|2xl|3xl|xl)\b/gi);
  for (const match of named) found.push(match[1].toLowerCase());
  return Array.from(new Set(found));
}

export function parseColors(utterance: string): string[] {
  const text = utterance.toLowerCase();
  const found: string[] = [];
  for (const [canonical, aliases] of Object.entries(COLOR_ALIASES)) {
    if (aliases.some((alias) => new RegExp(`\\b${alias}\\b`, "i").test(text))) {
      found.push(canonical);
    }
  }
  return found;
}

export function parseExcludedBrands(utterance: string): string[] {
  const text = utterance.toLowerCase();
  const found: string[] = [];
  for (const brand of BRANDS) {
    const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
      new RegExp(
        `\\b(?:no|not|never|without|skip|avoid|hate|don't like|dont like|i don't like|i dont like)\\s+${escaped}\\b`,
        "i"
      ).test(text)
    ) {
      found.push(brand);
    }
  }
  return found;
}

export function inferShopPersona(utterance: string): ShopPersona | undefined {
  const text = utterance.toLowerCase();
  if (/\b(gift|gifting|present|birthday gift)\b/.test(text)) return "gifting";
  if (/\b(premium|luxury|flagship)\b/.test(text)) return "premium";
  if (/\b(budget|cheap|sasta|value)\b/.test(text)) return "budget";
  if (/\b(college|campus|class|hostel)\b/.test(text)) return "college";
  if (/\b(office|work|interview|formal|coding|professional)\b/.test(text)) return "work";
  if (/\b(casual|everyday|daily)\b/.test(text)) return "casual";
  return undefined;
}

export function inferSortBy(utterance: string): ShopSortBy | undefined {
  const text = utterance.toLowerCase();
  if (/\b(cheapest|price low|lowest price|sasta)\b/.test(text)) return "price_low";
  if (/\b(expensive|premium|highest price)\b/.test(text)) return "price_high";
  if (/\b(rating|reviews|highest rated)\b/.test(text)) return "rating";
  if (/\b(best|top)\b/.test(text)) return "best";
  return undefined;
}

export function inferLanguageHint(utterance: string): string | undefined {
  if (/[\u0B80-\u0BFF]/.test(utterance)) return "Tamil";
  if (/[\u0900-\u097F]/.test(utterance)) return "Hindi";
  if (/\b(enakku|venum|kulla|kudu|da|thambi|machan|panna|irukka|nalla|edhavadhu)\b/i.test(utterance)) {
    return "Tanglish";
  }
  if (/\b(mujhe|chahiye|hai|kya|acha|bhai|yaar|sasta|dikhao|thoda|kapde)\b/i.test(utterance)) {
    return "Hinglish";
  }
  return undefined;
}

export function parseSimilarOrdinal(utterance: string): number | undefined {
  const text = utterance.toLowerCase();
  if (/\b(more like|similar to|like)\b/.test(text) && /\b(2nd|second)\b/.test(text)) return 2;
  if (/\b(more like|similar to|like)\b/.test(text) && /\b(1st|first)\b/.test(text)) return 1;
  if (/\b(more like|similar to|like)\b/.test(text) && /\b(3rd|third)\b/.test(text)) return 3;
  const nth = text.match(/\b(?:the\s+)?(\d+)(?:st|nd|rd|th)\b/);
  if (nth && /\b(like|similar)\b/.test(text)) {
    const n = Number(nth[1]);
    if (n >= 1 && n <= 12) return n;
  }
  return undefined;
}

export function productMatchesColor(haystack: string, colors?: string[]): boolean {
  if (!colors?.length) return true;
  const blob = haystack.toLowerCase();
  return colors.some((color) => {
    const aliases = COLOR_ALIASES[color] ?? [color];
    return aliases.some((alias) => blob.includes(alias));
  });
}
