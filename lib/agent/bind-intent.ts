import type { ConstraintSet } from "@/lib/agent/intent-parser";
import type { Product } from "@/lib/catalog";
import {
  catalogSearchQuery,
  containsTerm,
  extractProductNoun,
  queryTokens,
} from "@/lib/agent/search-query";

const NOUN_ALIASES: Record<string, string[]> = {
  milk: ["milk"],
  atta: ["atta"],
  paneer: ["paneer"],
  curd: ["curd", "dahi"],
  oil: ["oil", "ghee"],
  kurta: ["kurta", "kurti", "kurtas", "kurtis"],
  saree: ["saree", "sari", "sarees"],
  jeans: ["jeans", "denim"],
  shirt: ["shirt", "shirts"],
  shoes: ["shoe", "shoes", "oxford", "derby", "loafer", "brogue"],
  shoe: ["shoe", "shoes", "oxford", "derby", "loafer", "brogue"],
  chappal: ["chappal", "chappals", "slipper", "slippers", "kolhapuri"],
  sandal: ["sandal", "sandals"],
  umbrella: ["umbrella"],
  sunscreen: ["sunscreen", "sunblock", "spf"],
  lipstick: ["lipstick"],
  serum: ["serum"],
};

const FORMAL_ALIASES = [
  "formal",
  "office",
  "oxford",
  "derby",
  "brogue",
  "loafer",
  "dress shoe",
  "lace-up",
  "lace up",
];

const WOMENS_ITEMS =
  /\b(saree|sari|kurti|jhumka|lehenga|blouse|bellies|heels|gown|dress)\b/;
const MENS_ONLY = /\b(sherwani)\b/;

function aliasesFor(noun?: string): string[] {
  if (!noun) return [];
  return NOUN_ALIASES[noun] ?? [noun];
}

function haystack(product: Product): string {
  return `${product.name} ${product.description} ${product.brand ?? ""} ${product.occasion_tags.join(" ")}`.toLowerCase();
}

function askedText(constraints: ConstraintSet): string {
  return `${constraints.rawUtterance} ${constraints.searchQuery}`.toLowerCase();
}

function saidKurti(constraints: ConstraintSet): boolean {
  return /\bkurti/.test(askedText(constraints));
}

function saidKurta(constraints: ConstraintSet): boolean {
  return /\bkurta/.test(askedText(constraints));
}

function matchesNoun(product: Product, noun?: string): boolean {
  if (!noun) return true;
  const hay = `${product.name} ${product.brand ?? ""}`.toLowerCase();
  return aliasesFor(noun).some((alias) => containsTerm(hay, alias));
}

function matchesSpokenEthnic(product: Product, constraints: ConstraintSet): boolean {
  const name = product.name.toLowerCase();
  const kurti = saidKurti(constraints);
  const kurta = saidKurta(constraints);
  if (kurti && !kurta) {
    return containsTerm(name, "kurti");
  }
  if (kurta && !kurti) {
    if (containsTerm(name, "kurti") && !containsTerm(name, "kurta")) return false;
  }
  return true;
}

function matchesBrand(product: Product, brand?: string): boolean {
  if (!brand) return true;
  return containsTerm(haystack(product), brand);
}

function isFormalIntent(constraints: ConstraintSet): boolean {
  const blob = `${constraints.searchQuery} ${constraints.occasion ?? ""} ${constraints.useCase ?? ""}`.toLowerCase();
  return /\b(formal|interview|office|oxford)\b/.test(blob);
}

function hasForbidden(product: Product, constraints: ConstraintSet): boolean {
  const hay = haystack(product);
  const asked = askedText(constraints);
  if (isFormalIntent(constraints)) {
    if (
      /\b(sport|sports|sneaker|sneakers|running|training|jogging|cleat|canvas|hiking|hiker|trail|trek)\b/.test(
        hay
      )
    ) {
      return true;
    }
  }
  if (!/\b(boy|boys|girl|girls|kid|kids|baby|infant|child)\b/.test(asked)) {
    if (/\b(boys|girls|kids|kid's|baby|infant)\b/.test(hay)) return true;
  }
  return false;
}

function matchesFormal(product: Product): boolean {
  const hay = haystack(product);
  return FORMAL_ALIASES.some((term) => containsTerm(hay, term));
}

function requiredModifiers(constraints: ConstraintSet): string[] {
  const tokens = queryTokens(catalogSearchQuery(constraints));
  const skip = new Set(
    [
      constraints.productNoun,
      constraints.brand,
      constraints.audience,
      "women",
      "woman",
      "womens",
      "men",
      "mens",
      "ladies",
      "cotton",
      ...(aliasesFor(constraints.productNoun)),
    ]
      .filter(Boolean)
      .map((token) => token!.toLowerCase())
  );
  return tokens.filter((token) => !skip.has(token) && token.length >= 4);
}

function matchesGender(product: Product, constraints: ConstraintSet): boolean {
  if (!constraints.audience) return true;
  const hay = haystack(product);
  const name = product.name.toLowerCase();
  if (constraints.audience === "women") {
    if (/\b(men|mens|man's|boys|boy)\b/.test(name) && !/\b(women|woman|womens|ladies)\b/.test(name)) {
      return false;
    }
    if (MENS_ONLY.test(hay) && !/\b(women|woman|ladies)\b/.test(name)) return false;
    if (/\b(women|woman|womens|ladies|female|girl)\b/.test(hay)) return true;
    if (WOMENS_ITEMS.test(hay) || product.category === "jewellery") return true;
    return !/\b(men|mens|boys|boy)\b/.test(hay);
  }
  if (/\b(women|woman|ladies|girls)\b/.test(name) && !/\b(men|mens)\b/.test(name)) {
    return false;
  }
  if (WOMENS_ITEMS.test(name) && !/\b(men|mens)\b/.test(name)) return false;
  return true;
}

function matchesModifiers(product: Product, constraints: ConstraintSet): boolean {
  const mods = requiredModifiers(constraints);
  const hay = haystack(product);
  if (isFormalIntent(constraints) && !matchesFormal(product)) return false;
  if (mods.length === 0) return true;
  return mods.every((mod) => {
    if (mod === "formal") return matchesFormal(product);
    if (mod === "cotton") return containsTerm(hay, "cotton") || containsTerm(hay, "khadi");
    return containsTerm(hay, mod);
  });
}

function matchesOccasion(product: Product, occasion?: string): boolean {
  if (!occasion) return false;
  const needle = occasion.toLowerCase();
  return product.occasion_tags.some((tag) => {
    const hay = tag.toLowerCase();
    return hay === needle || hay.includes(needle) || needle.includes(hay);
  });
}

export function bindProductsToIntent(products: Product[], constraints: ConstraintSet): Product[] {
  const noun = constraints.productNoun || extractProductNoun(catalogSearchQuery(constraints));
  const brand = constraints.brand;

  const typed = products.filter(
    (product) =>
      matchesNoun(product, noun) &&
      matchesSpokenEthnic(product, constraints) &&
      !hasForbidden(product, constraints)
  );
  if (typed.length === 0) return [];

  let pool = typed;
  if (brand) {
    const branded = pool.filter((product) => matchesBrand(product, brand));
    if (branded.length === 0) return [];
    pool = branded;
  }

  const gendered = pool.filter((product) => matchesGender(product, constraints));
  if (constraints.audience) {
    pool = gendered;
    if (pool.length === 0) return [];
  }

  if (constraints.maxPrice && constraints.maxPrice > 0) {
    const inBudget = pool.filter((product) => product.price <= constraints.maxPrice!);
    if (inBudget.length > 0) {
      pool = inBudget;
    } else {
      pool = [...pool].sort((a, b) => a.price - b.price).slice(0, 3);
    }
  }

  const withMods = pool.filter((product) => matchesModifiers(product, constraints));
  const rankedPool = withMods.length > 0 ? withMods : pool;
  return [...rankedPool].sort(
    (a, b) => intentFitScore(b, constraints) - intentFitScore(a, constraints)
  );
}

export function intentFitScore(product: Product, constraints: ConstraintSet): number {
  const noun = constraints.productNoun || extractProductNoun(catalogSearchQuery(constraints));
  const name = product.name.toLowerCase();
  const hay = haystack(product);
  let score = 0;

  if (matchesNoun(product, noun)) score += 40;
  if (!matchesSpokenEthnic(product, constraints)) score -= 24;
  if (saidKurti(constraints) && containsTerm(name, "kurti")) score += 18;
  if (saidKurta(constraints) && !saidKurti(constraints) && containsTerm(name, "kurta")) score += 18;

  const skip = new Set(["women", "woman", "womens", "men", "mens", "ladies"]);
  for (const token of queryTokens(catalogSearchQuery(constraints))) {
    if (skip.has(token)) continue;
    if (containsTerm(name, token)) score += 10;
    else if (aliasesFor(noun).includes(token) || token === noun) score += 8;
    else if (containsTerm(hay, token)) score += 3;
  }

  if (constraints.brand && matchesBrand(product, constraints.brand)) score += 28;
  if (matchesGender(product, constraints)) score += 10;
  if (constraints.category && product.category === constraints.category) score += 8;
  if (matchesOccasion(product, constraints.occasion)) score += 22;
  if (isFormalIntent(constraints) && matchesFormal(product)) score += 16;
  if (constraints.occasion === "interview") {
    if (containsTerm(name, "oxford")) score += 18;
    else if (containsTerm(name, "derby")) score += 8;
    else if (containsTerm(name, "loafer")) score += 2;
    if (/\bpatent\b/.test(hay)) score -= 4;
    if (/\b(faux|synthetic)\b/.test(hay)) score -= 16;
    if (containsTerm(hay, "leather") && !/\b(faux|synthetic)\b/.test(hay)) score += 8;
  }
  if (constraints.maxPrice && product.price <= constraints.maxPrice) score += 14;
  if (hasForbidden(product, constraints)) score -= 50;

  score += Math.round(product.rating * 5);
  if (product.review_count >= 1000) score += 6;
  else if (product.review_count >= 400) score += 3;
  if (product.mrp > product.price) {
    score += Math.min(8, Math.round(((product.mrp - product.price) / product.mrp) * 10));
  }
  return score;
}
