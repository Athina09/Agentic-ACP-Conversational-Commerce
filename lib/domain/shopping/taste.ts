import type { ConstraintSet } from "@/lib/domain/shopping/intent";

export type ShopperTaste = {
  typicalBudget?: number;
  brands: string[];
  occasions: string[];
  nouns: string[];
  likesSpeed: boolean;
  likesValue: boolean;
  wantsEveryday: boolean;
  lastOrder?: string;
  lookingFor?: string;
  pastChats: string[];
};

const BRANDS = [
  "amul",
  "mother dairy",
  "nandini",
  "myntra",
  "nike",
  "puma",
  "adidas",
  "bata",
  "woodland",
];

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function median(values: number[]) {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

export function inferTaste(input: {
  userUtterances?: string[];
  lookingFor?: string;
  lastPicks?: { name: string; price: number }[];
  lastOrder?: string;
  pastChats?: string[];
  lastConstraints?: ConstraintSet;
}): ShopperTaste {
  const spoken = [
    ...(input.userUtterances ?? []),
    input.lookingFor ?? "",
    ...(input.pastChats ?? []),
    input.lastConstraints?.rawUtterance ?? "",
    input.lastOrder ?? "",
  ]
    .join(" ")
    .toLowerCase();

  const brands = unique([
    input.lastConstraints?.brand ?? "",
    ...BRANDS.filter((brand) => spoken.includes(brand)),
    ...(input.lastPicks ?? [])
      .map((pick) => BRANDS.find((brand) => pick.name.toLowerCase().includes(brand)) ?? "")
      .filter(Boolean),
  ]);

  const occasions = unique(
    [
      input.lastConstraints?.occasion,
      /(interview|job)/.test(spoken) ? "interview" : "",
      /(diwali|festive|navratri|party|parties|sangeet)/.test(spoken) ? "festive" : "",
      /(office|work|formal)/.test(spoken) ? "office" : "",
    ].filter((value): value is string => Boolean(value))
  );

  const nouns = unique(
    [
      input.lastConstraints?.productNoun,
      /\bmilk\b/.test(spoken) ? "milk" : "",
      /\bkurtis?\b/.test(spoken) ? "kurta" : "",
      /\b(shoe|oxford|formal)\b/.test(spoken) ? "shoes" : "",
    ].filter((value): value is string => Boolean(value))
  );

  const prices = (input.lastPicks ?? [])
    .map((pick) => pick.price)
    .filter((price) => price > 0);
  if (input.lastConstraints?.maxPrice) prices.push(input.lastConstraints.maxPrice);

  return {
    typicalBudget: median(prices),
    brands,
    occasions,
    nouns,
    likesSpeed: /\b(10 mins|quick|urgent|asap|today|tomorrow|fast)\b/.test(spoken),
    likesValue: /\b(cheaper|sasta|under|budget|cheap|value)\b/.test(spoken),
    wantsEveryday: /\b(everyday|daily|regular|usual|same)\b/.test(spoken) || /\bmilk\b/.test(spoken),
    lastOrder: input.lastOrder,
    lookingFor: input.lookingFor || input.lastConstraints?.searchQuery,
    pastChats: (input.pastChats ?? []).slice(0, 12),
  };
}
