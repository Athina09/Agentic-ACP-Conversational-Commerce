import { budgetCeiling, budgetFloor, priceFitScore, type ConstraintSet } from "@/lib/domain/shopping/intent";
import type { Product } from "@/lib/domain/product";
import {
  catalogSearchQuery,
  containsTerm,
  extractProductNoun,
  looksLikeFootwear,
  queryTokens,
} from "@/lib/domain/shopping/search-query";
import { FORMAL_ALIASES, MENS_ONLY, WOMENS_ITEMS } from "@/lib/domain/taxonomy";
import { getScoringConfig } from "@/lib/domain/shopping/scoring-config";

const NOUN_ALIASES: Record<string, string[]> = {
  milk: ["milk", "doodh", "taaza"],
  atta: ["atta"],
  paneer: ["paneer"],
  curd: ["curd", "dahi"],
  oil: ["oil", "ghee"],
  kurta: ["kurta", "kurti", "kurtas", "kurtis"],
  laptop: ["laptop", "notebook", "macbook", "chromebook", "ultrabook"],
  phone: ["phone", "mobile", "smartphone", "iphone"],
  earbuds: ["earbud", "earbuds", "earphone", "earphones", "headphone", "headphones", "airpods", "tws", "buds"],
  album: ["album", "albums", "vinyl", "lp", "cd"],
  vinyl: ["vinyl", "lp", "album"],
  cd: ["cd", "cds", "album"],
  saree: ["saree", "sari", "sarees"],
  jeans: ["jeans", "denim"],
  shirt: ["shirt", "shirts"],
  shoes: ["shoe", "shoes", "oxford", "derby", "loafer", "brogue", "lace-up", "lace", "sneaker", "sneakers", "chuck", "chucks"],
  shoe: ["shoe", "shoes", "oxford", "derby", "loafer", "brogue", "lace-up", "lace", "sneaker", "sneakers", "chuck", "chucks"],
  chappal: ["chappal", "chappals", "slipper", "slippers", "kolhapuri"],
  sandal: ["sandal", "sandals"],
  umbrella: ["umbrella"],
  lipstick: ["lipstick", "lip"],
  serum: ["serum"],
  necklace: ["necklace", "necklaces", "choker", "pendant", "chain"],
  jhumka: ["jhumka", "jhumkas", "earring", "earrings", "jhumki"],
  spice: ["spice", "spices", "pepper", "masala", "chilli", "chili"],
  pepper: ["pepper", "spice", "spices"],
  paste: ["paste", "ginger", "garlic"],
  ginger: ["ginger"],
  garlic: ["garlic"],
  masala: ["masala", "spice", "spices"],
  furniture: [
    "furniture",
    "sofa",
    "sofas",
    "couch",
    "table",
    "chair",
    "bed",
    "mattress",
    "wardrobe",
    "cupboard",
    "dining",
    "ottoman",
    "recliner",
    "bookshelf",
  ],
  sofa: ["sofa", "sofas", "couch", "sectional", "loveseat", "recliner", "furniture"],
  table: ["table", "tables", "dining", "coffee table", "study table", "desk"],
  chair: ["chair", "chairs", "stool", "recliner"],
  bed: ["bed", "beds", "mattress", "divan", "cot"],
};

function aliasesFor(noun?: string): string[] {
  if (!noun) return [];
  return NOUN_ALIASES[noun] ?? [noun];
}

const BRAND_ALIASES: Record<string, string[]> = {
  converse: ["converse", "chuck taylor", "chuck", "all star", "all-star"],
  nike: ["nike"],
  adidas: ["adidas"],
  puma: ["puma"],
  boat: ["boat", "boAt"],
};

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
  if (!noun) return false;
  const hay = `${product.name} ${product.brand ?? ""}`.toLowerCase();
  if (aliasesFor(noun).some((alias) => containsTerm(hay, alias))) return true;
  if (noun === "milk") return looksLikeDailyMilk(product);
  if (noun === "laptop") return looksLikeLaptop(product);
  return false;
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
  const hay = haystack(product);
  const aliases = BRAND_ALIASES[brand.toLowerCase()] ?? [brand];
  return aliases.some((alias) => containsTerm(hay, alias) || hay.includes(alias.toLowerCase()));
}

function isFormalIntent(constraints: ConstraintSet): boolean {
  const blob = `${constraints.searchQuery} ${constraints.occasion ?? ""} ${constraints.useCase ?? ""}`.toLowerCase();
  return /\b(formal|interview|office|oxford)\b/.test(blob);
}

const DAIRY_BRANDS = ["amul", "mother dairy", "nandini", "aavin", "heritage", "gowardhan"];
const DAILY_MILK =
  /\b(milk|doodh|taaza|toned|full cream|homogenised|homogenized|fcm|dtm|pouch|carton|tetra|\d+\s*(ml|l|ltr|litre|liter)s?)\b/i;
const MILK_SIDES =
  /\b(condensed|mithai|mate|flavoured|flavored|kesar|chocolate|badam|shake|lassi|buttermilk|whey|rabri|peda|ice.?cream|milkshake|paneer|curd|dahi|ghee|butter|cheese|yogurt)\b/i;

function looksLikeDailyMilk(product: Product): boolean {
  const hay = haystack(product);
  const nameBrand = `${product.name} ${product.brand ?? ""}`.toLowerCase();
  if (MILK_SIDES.test(hay) && !containsTerm(nameBrand, "milk") && !containsTerm(nameBrand, "taaza")) {
    return false;
  }
  if (containsTerm(nameBrand, "milk") || containsTerm(nameBrand, "doodh")) return true;
  if (DAIRY_BRANDS.some((brand) => containsTerm(hay, brand))) {
    return DAILY_MILK.test(hay);
  }
  return false;
}

function looksLikeLaptop(product: Product): boolean {
  const nameBrand = `${product.name} ${product.brand ?? ""}`.toLowerCase();
  if (/\b(sleeve|backpack|daypack|messenger|bag|case|cover|pouch)\b/i.test(nameBrand)) {
    return false;
  }
  if (/\b(laptop|notebook|macbook|chromebook|ultrabook)\b/i.test(nameBrand)) return true;
  if (product.category !== "electronics") return false;
  const hay = haystack(product);
  if (/\b(laptop|notebook|macbook|chromebook|ultrabook|tablet)\b/i.test(hay)) return true;
  const pcBrand = /\b(hp|dell|lenovo|asus|acer|msi|apple|macbook)\b/i.test(hay);
  const spec = /\b(\d+(\.\d+)?\s*inch|ram|ssd|hdd|i[3579]|ryzen|core)\b/i.test(hay);
  return pcBrand && spec;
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
  if (isMilkAsk(constraints) && !looksLikeDailyMilk(product)) return true;
  if (isLaptopAsk(constraints) && !looksLikeLaptop(product)) return true;
  const noun = constraints.productNoun || extractProductNoun(catalogSearchQuery(constraints));
  if (noun === "shoes" || noun === "shoe" || looksLikeFootwear(asked)) {
    // Do not treat "mid top" / "high top" sneakers as clothing tops.
    if (/\b(kurti|kurta|saree|sari|lehenga|dress|blouse)\b/.test(hay)) return true;
  }
  if (/\b(bodycon|dress)\b/.test(asked) && !looksLikeFootwear(asked)) {
    if (/\b(kurti|kurta|saree|sari|oxford|shoe)\b/.test(hay) && !/\b(bodycon|dress)\b/.test(hay)) {
      return true;
    }
  }
  return false;
}

function isMilkAsk(constraints: ConstraintSet): boolean {
  const noun = constraints.productNoun || extractProductNoun(catalogSearchQuery(constraints));
  return noun === "milk" || containsTerm(askedText(constraints), "milk");
}

function isLaptopAsk(constraints: ConstraintSet): boolean {
  const noun = constraints.productNoun || extractProductNoun(catalogSearchQuery(constraints));
  const asked = askedText(constraints);
  if (noun === "phone" || containsTerm(asked, "iphone") || containsTerm(asked, "phone")) {
    return false;
  }
  return noun === "laptop" || containsTerm(asked, "laptop") || containsTerm(asked, "macbook");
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
      "blue",
      "black",
      "white",
      "green",
      "pink",
      "navy",
      "brown",
      "grey",
      "gray",
      "star",
      ...(constraints.colors ?? []),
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

function matchesAskedTokens(product: Product, constraints: ConstraintSet): boolean {
  const tokens = queryTokens(catalogSearchQuery(constraints)).filter(
    (token) => !["women", "woman", "womens", "men", "mens", "ladies"].includes(token)
  );
  if (tokens.length === 0) return true;
  const hay = haystack(product);
  const hits = tokens.filter(
    (token) => containsTerm(hay, token) || aliasesFor(token).some((alias) => containsTerm(hay, alias))
  );
  if (tokens.length === 1) {
    // A single broad category word (e.g. "electronics", "grocery") that isn't a known
    // product noun and doesn't appear verbatim in the name/description would otherwise
    // zero out every real match — fall back to the resolved catalog category instead of
    // requiring the literal word to appear on every listing.
    if (hits.length === 1) return true;
    return Boolean(constraints.category) && product.category === constraints.category;
  }
  return hits.length >= Math.max(1, Math.ceil(tokens.length * 0.5));
}

export function bindProductsToIntent(products: Product[], constraints: ConstraintSet): Product[] {
  const noun = constraints.productNoun || extractProductNoun(catalogSearchQuery(constraints));
  const brand = constraints.brand;

  const typed = products.filter(
    (product) =>
      (noun ? matchesNoun(product, noun) : matchesAskedTokens(product, constraints)) &&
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
    const floor = budgetFloor(constraints) ?? 0;
    const ceiling = budgetCeiling(constraints) ?? constraints.maxPrice;
    const inBand = pool.filter(
      (product) => product.price >= floor && product.price <= ceiling
    );
    if (inBand.length > 0) {
      pool = inBand;
    } else if (constraints.priceIntent === "around") {
      pool = [...pool]
        .sort(
          (a, b) =>
            Math.abs(a.price - constraints.maxPrice!) - Math.abs(b.price - constraints.maxPrice!)
        )
        .slice(0, 6);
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

function purchasablePool(products: Product[]): Product[] {
  return products.filter((product) => product.stock > 0 && product.price > 0);
}

function preferLiveListings(products: Product[]): Product[] {
  const live = products.filter(
    (product) => product.source && product.source !== "local"
  );
  return live.length > 0 ? live : products;
}

export function keepRelevantProducts(products: Product[], constraints: ConstraintSet): Product[] {
  const pool = purchasablePool(products);
  const live = pool.filter((product) => product.source && product.source !== "local");
  const boundLive = bindProductsToIntent(live, constraints);
  if (boundLive.length > 0) return boundLive;

  const boundAll = bindProductsToIntent(pool, constraints);
  if (boundAll.length > 0) return preferLiveListings(boundAll);

  if (isLaptopAsk(constraints) || isMilkAsk(constraints)) return [];
  if (constraints.brand) return [];

  const tokens = queryTokens(catalogSearchQuery(constraints)).filter(
    (token) => !["women", "woman", "womens", "men", "mens", "ladies"].includes(token)
  );
  const head = tokens[tokens.length - 1];
  if (!head || head.length < 3) return [];
  return preferLiveListings(
    pool.filter(
      (product) =>
        product.source !== "local" &&
        containsTerm(product.name, head) &&
        !hasForbidden(product, constraints)
    )
  );
}

export function intentFitScore(product: Product, constraints: ConstraintSet): number {
  const cfg = getScoringConfig().intentFit;
  const noun = constraints.productNoun || extractProductNoun(catalogSearchQuery(constraints));
  const name = product.name.toLowerCase();
  const hay = haystack(product);
  let score = 0;

  if (matchesNoun(product, noun)) score += cfg.nounMatch;
  if (!matchesSpokenEthnic(product, constraints)) score += cfg.ethnicMismatch;
  if (saidKurti(constraints) && containsTerm(name, "kurti")) score += cfg.spokenEthnicBonus;
  if (saidKurta(constraints) && !saidKurti(constraints) && containsTerm(name, "kurta")) {
    score += cfg.spokenEthnicBonus;
  }

  const skip = new Set(["women", "woman", "womens", "men", "mens", "ladies"]);
  for (const token of queryTokens(catalogSearchQuery(constraints))) {
    if (skip.has(token)) continue;
    if (containsTerm(name, token)) score += cfg.nameTokenHit;
    else if (aliasesFor(noun).includes(token) || token === noun) score += cfg.aliasTokenHit;
    else if (containsTerm(hay, token)) score += cfg.descriptionTokenHit;
  }

  if (constraints.brand && matchesBrand(product, constraints.brand)) score += cfg.brandMatch;
  if (matchesGender(product, constraints)) score += cfg.genderMatch;
  if (constraints.category && product.category === constraints.category) score += cfg.categoryMatch;
  if (matchesOccasion(product, constraints.occasion)) score += cfg.occasionMatch;
  if (isFormalIntent(constraints) && matchesFormal(product)) score += cfg.formalMatch;
  if (constraints.occasion === "interview") {
    if (containsTerm(name, "oxford")) score += cfg.interviewOxford;
    else if (containsTerm(name, "derby")) score += cfg.interviewDerby;
    else if (containsTerm(name, "loafer")) score += cfg.interviewLoafer;
    if (/\bpatent\b/.test(hay)) score += cfg.interviewPatent;
    if (/\b(faux|synthetic)\b/.test(hay)) score += cfg.interviewFaux;
    if (containsTerm(hay, "leather") && !/\b(faux|synthetic)\b/.test(hay)) score += cfg.interviewLeather;
  }
  if (constraints.maxPrice) score += priceFitScore(product.price, constraints);
  if (hasForbidden(product, constraints)) score += cfg.forbiddenPenalty;

  score += Math.round(product.rating * 5);
  if (product.review_count >= 1000) score += cfg.highReviews;
  else if (product.review_count >= 400) score += cfg.mediumReviews;
  if (product.mrp > product.price && constraints.priceIntent !== "around") {
    score += Math.min(cfg.maxDiscountBonus, Math.round(((product.mrp - product.price) / product.mrp) * 10));
  }
  return score;
}
