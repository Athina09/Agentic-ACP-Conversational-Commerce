export const CATEGORY_PATTERNS: Record<string, RegExp> = {
  grocery:
    /\b(milk|atta|dal|rice|grocery|groceries|bread|egg|curd|dahi|paneer|oil|ghee|sugar|salt|tea|coffee|biscuit|snack|vegetable|fruit|onion|tomato|potato|pepper|spice|spices|masala|paste|ginger|garlic|chilli|chili|turmeric)\b/i,
  beauty:
    /\b(lipstick|serum|makeup|perfume|sunscreen|skincare|moisturizer|shampoo|beauty|nykaa)\b/i,
  ethnic:
    /\b(kurta|kurti|kurtis|saree|sarees|sari|saris|lehenga|sherwani|ethnic|dupatta|salwar)\b/i,
  jewellery: /\b(jhumka|earring|jewellery|jewelry|necklace)\b/i,
  footwear:
    /\b(shoe|footwear|boot|oxford|derby|sneaker|loafer|flip-flop|flipflop|hiker|slipper|chappal|kolhapuri|mojari|sandal|bellies|belly|lace[\s-]?up)\b/i,
  outerwear: /\b(jacket|blazer|hoodie|outerwear|coat|poncho)\b/i,
  accessories: /\b(watch|sock|daypack|backpack|tie|umbrella|accessory|accessories)\b/i,
  clothing: /\b(tee|t-shirt|shirt|jeans|pant|chino|trouser|clothing|apparel|formals|dress)\b/i,
  home:
    /\b(furniture|sofa|sofas|couch|couches|table|tables|chair|chairs|bed|beds|mattress|wardrobe|cupboard|dining|bookshelf|ottoman|recliner)\b/i,
  electronics:
    /\b(laptop|laptops|notebook|macbook|chromebook|ultrabook|tablet|ipad|iphone|iphones|phone|phones|mobile|smartphone|pixel|galaxy|oneplus|headphones|earphones|earphone|earbuds|airpods|monitor|charger)\b/i,
  media: /\b(album|albums|vinyl|vinyls|cds?|\blp\b)\b/i,
};

export const CATEGORY_ALIASES: Record<string, string> = {
  grocery: "grocery",
  groceries: "grocery",
  food: "grocery",
  beauty: "beauty",
  skincare: "beauty",
  makeup: "beauty",
  ethnic: "ethnic",
  "festive wear": "ethnic",
  jewellery: "jewellery",
  jewelry: "jewellery",
  footwear: "footwear",
  shoes: "footwear",
  shoe: "footwear",
  outerwear: "outerwear",
  accessories: "accessories",
  accessory: "accessories",
  clothing: "clothing",
  apparel: "clothing",
  fashion: "clothing",
  clothes: "clothing",
  home: "home",
  furniture: "home",
  sofa: "home",
  shopping: "shopping",
  general: "shopping",
  electronics: "electronics",
  laptop: "electronics",
  laptops: "electronics",
  media: "media",
  album: "media",
  vinyl: "media",
};

export const MERCHANT_NAMES: Record<string, string> = {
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
  meesho: "Meesho",
  pepperfry: "Pepperfry",
  urbanladder: "Urban Ladder",
  woodenstreet: "WoodenStreet",
  wakefit: "Wakefit",
  homelane: "HomeLane",
  nilkamal: "Nilkamal",
  godrejinterio: "Godrej Interio",
  durian: "Durian",
  furlenco: "Furlenco",
  rentomojo: "Rentomojo",
  ikea: "IKEA",
};

const MERCHANT_TYPOS: [RegExp, string][] = [
  [/\bamazxon\b/gi, "amazon"],
  [/\bamazom\b/gi, "amazon"],
  [/\bamazone\b/gi, "amazon"],
  [/\bamazzon\b/gi, "amazon"],
  [/\bamzon\b/gi, "amazon"],
  [/\bamzn\b/gi, "amazon"],
  [/\bmamzon\b/gi, "amazon"],
  [/\bamazn\b/gi, "amazon"],
  [/\bflipcart\b/gi, "flipkart"],
  [/\bflpkart\b/gi, "flipkart"],
  [/\bflikart\b/gi, "flipkart"],
  [/\bflipkartt\b/gi, "flipkart"],
  [/\bflipkard\b/gi, "flipkart"],
  [/\bblinkt\b/gi, "blinkit"],
  [/\bblinkot\b/gi, "blinkit"],
  [/\bblink\s?it\b/gi, "blinkit"],
  [/\bzeptoo\b/gi, "zepto"],
  [/\bzeptro\b/gi, "zepto"],
  [/\bmyntraa\b/gi, "myntra"],
  [/\bmintra\b/gi, "myntra"],
  [/\bnykka\b/gi, "nykaa"],
  [/\bnyka\b/gi, "nykaa"],
];

const MERCHANT_DOTCOM_TYPOS: [RegExp, string][] = Object.keys(MERCHANT_NAMES).map((key) => [
  new RegExp(`\\b${key}\\.?com\\b`, "gi"),
  key,
]);

export function fixMerchantTypos(text: string) {
  const withDotComFixed = MERCHANT_DOTCOM_TYPOS.reduce(
    (next, [pattern, replacement]) => next.replace(pattern, replacement),
    text
  );
  return MERCHANT_TYPOS.reduce((next, [pattern, replacement]) => next.replace(pattern, replacement), withDotComFixed);
}

const MERCHANT_KEYS = Object.keys(MERCHANT_NAMES).join("|");

export const MERCHANT_PATTERN = new RegExp(`\\b(${MERCHANT_KEYS})\\b`, "i");
export const MERCHANT_CONTEXT_PATTERN = new RegExp(
  `\\b(?:from|on|in|at)\\s+(${MERCHANT_KEYS})\\b`,
  "i"
);

export const OCCASION_PATTERNS: [RegExp, string][] = [
  [/(interview|job interview|panel|placement)/i, "interview"],
  [/(diwali|deepavali|festive|navratri|eid|puja|pooja|durga|part+y|parties|club|night out)/i, "festive"],
  [/(trek|trekking|hike|hiking|trail)/i, "trek"],
  [/(rain|rainy|monsoon|shower|downpour)/i, "monsoon"],
  [/(office|work|desk|corporate)/i, "office"],
  [/(formal|formals|black-tie|black tie)/i, "formal"],
  [/(college|campus|hostel)/i, "college"],
  [/(beach|pool)/i, "beach"],
  [/(wedding|sangeet|reception|birthday)\b/i, "wedding"],
  [/(casual|weekend)/i, "casual"],
  [/(outdoor)/i, "outdoor"],
];

export const FEATURE_KEYWORDS = [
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
] as const;

export const AUDIENCE_PATTERNS = {
  women: /\b(women|woman|womens|ladies|lady|female)\b/i,
  men: /\b(men|mens|man|gents|male)\b/i,
} as const;

export const BRANDS = [
  "mother dairy",
  "maybelline",
  "nandini",
  "britannia",
  "nestle",
  "nivea",
  "lakme",
  "amul",
  "parle",
  "nike",
  "adidas",
  "puma",
  "converse",
  "reebok",
  "skechers",
  "bata",
  "boat",
  "samsung",
  "oneplus",
  "woodland",
  "lenovo",
  "hp",
  "dell",
  "asus",
  "apple",
] as const;

export const FOOTWEAR_PATTERN =
  /\b(shoes?|oxfords?|footwear|sneakers?|loafers?|sandals?|chappals?|lace[\s-]?ups?|boot|derby|hiker|slipper|bellies|belly|mojari|kolhapuri)\b/i;

export const PRODUCT_NOUNS = [
  "milk",
  "atta",
  "paneer",
  "curd",
  "oil",
  "kurti",
  "kurtis",
  "kurta",
  "saree",
  "sarees",
  "jeans",
  "shirt",
  "shoes",
  "shoe",
  "oxford",
  "oxfords",
  "chappal",
  "sandal",
  "umbrella",
  "sunscreen",
  "lipstick",
  "serum",
  "necklace",
  "necklaces",
  "choker",
  "pendant",
  "jhumka",
  "jhumkas",
  "earring",
  "earrings",
  "bodycon",
  "dress",
  "pepper",
  "spice",
  "spices",
  "masala",
  "paste",
  "ginger",
  "garlic",
  "laptop",
  "laptops",
  "notebook",
  "macbook",
  "sneakers",
  "sneaker",
  "phone",
  "iphone",
  "iphones",
  "mobile",
  "smartphone",
  "headphones",
  "earbuds",
  "earphone",
  "earphones",
  "airpods",
  "tws",
  "tablet",
  "album",
  "albums",
  "vinyl",
  "vinyls",
  "cd",
  "cds",
  "lp",
  "furniture",
  "sofa",
  "sofas",
  "couch",
  "couches",
  "table",
  "tables",
  "chair",
  "chairs",
  "bed",
  "beds",
  "mattress",
  "wardrobe",
  "cupboard",
  "dining",
] as const;

export const NOUN_NORMALIZE: Record<string, string> = {
  kurti: "kurta",
  kurtis: "kurta",
  kurtas: "kurta",
  oxford: "shoes",
  oxfords: "shoes",
  shoe: "shoes",
  sarees: "saree",
  sari: "saree",
  necklaces: "necklace",
  choker: "necklace",
  pendant: "necklace",
  jhumkas: "jhumka",
  earrings: "jhumka",
  earring: "jhumka",
  bodycon: "dress",
  dresses: "dress",
  spices: "spice",
  chilli: "spice",
  chili: "spice",
  laptops: "laptop",
  notebook: "laptop",
  macbook: "laptop",
  iphone: "phone",
  iphones: "phone",
  mobile: "phone",
  smartphone: "phone",
  headphones: "earbuds",
  earbuds: "earbuds",
  earphone: "earbuds",
  earphones: "earbuds",
  airpods: "earbuds",
  tws: "earbuds",
  albums: "album",
  vinyls: "vinyl",
  cds: "cd",
  lp: "album",
  sofas: "sofa",
  couches: "couch",
  couch: "sofa",
  furniture: "furniture",
  tables: "table",
  chairs: "chair",
  beds: "bed",
};

export const FORMAL_ALIASES = [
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

export const WOMENS_ITEMS = /\b(saree|sari|kurti|jhumka|lehenga|blouse|bellies|heels|gown|dress)\b/;
export const MENS_ONLY = /\b(sherwani)\b/;

export const PLATFORM_CATEGORY: Record<string, string> = {
  BlinkIt: "grocery",
  Zepto: "grocery",
  Swiggy: "grocery",
  BigBasket: "grocery",
  DMart: "grocery",
  JioMart: "grocery",
  Minutes: "grocery",
  Amazon: "shopping",
  Nykaa: "beauty",
  Myntra: "clothing",
  Flipkart: "shopping",
};

export function inferCategory(text: string): string | undefined {
  if (CATEGORY_PATTERNS.grocery.test(text)) return "grocery";
  if (CATEGORY_PATTERNS.beauty.test(text)) return "beauty";
  if (CATEGORY_PATTERNS.electronics.test(text)) return "electronics";
  if (CATEGORY_PATTERNS.media.test(text)) return "media";
  if (looksLikeFootwear(text) || CATEGORY_PATTERNS.footwear.test(text)) return "footwear";
  if (CATEGORY_PATTERNS.ethnic.test(text) && !/\b(bodycon|dress)\b/i.test(text)) return "ethnic";
  if (CATEGORY_PATTERNS.jewellery.test(text)) return "jewellery";
  if (CATEGORY_PATTERNS.outerwear.test(text)) return "outerwear";
  if (CATEGORY_PATTERNS.accessories.test(text)) return "accessories";
  if (CATEGORY_PATTERNS.clothing.test(text)) return "clothing";
  if (CATEGORY_PATTERNS.home.test(text)) return "home";
  return undefined;
}

export function normalizeCategory(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  const value = raw.toLowerCase().trim();
  return CATEGORY_ALIASES[value] ?? value;
}

export function extractMerchant(text: string): string | undefined {
  const normalized = fixMerchantTypos(text);
  const contextMatch = normalized.match(MERCHANT_CONTEXT_PATTERN);
  if (contextMatch) return MERCHANT_NAMES[contextMatch[1].toLowerCase()];
  const directMatch = normalized.match(MERCHANT_PATTERN);
  if (directMatch) return MERCHANT_NAMES[directMatch[1].toLowerCase()];
  return undefined;
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "get me nike shoes from nike website itself" — a brand isn't a store we can search
 * (no provider here reaches a brand's own D2C site), but treating it as a plain brand
 * filter would silently hand back marketplace listings as if they'd satisfied "from the
 * brand's own site". Recognizing the ask lets the caller set preferredMerchant to the
 * brand so the existing "couldn't find it on X" honesty path in recommend.ts kicks in
 * instead of presenting Flipkart/Amazon results as the brand's own storefront. */
export function extractBrandOwnSiteRequest(text: string, brand?: string): string | undefined {
  if (!brand) return undefined;
  const escaped = escapeRegExp(brand);
  const ownSite = new RegExp(
    `\\bfrom\\s+(?:the\\s+)?${escaped}(?:'s)?\\s+(?:own\\s+|official\\s+)?(?:website|site|store|app|page)\\b|` +
      `\\b${escaped}\\.com\\b|\\bdirectly\\s+from\\s+${escaped}\\b|\\bofficial\\s+${escaped}\\b`,
    "i"
  );
  if (!ownSite.test(text)) return undefined;
  return brand.charAt(0).toUpperCase() + brand.slice(1);
}

/**
 * Capture an arbitrary store the shopper names in free text — "from the vintage
 * closet of kamali store", "on House of Masaba", "at Suta boutique" — even when
 * it's not a marketplace we have a provider for. The caller sets it as
 * `preferredMerchant` so websearch can run a store-scoped pass (and the
 * "couldn't find it on X" honesty path stays honest).
 */
export function extractNamedStore(text: string): string | undefined {
  // Strong terminal ("… store / shop / boutique / website"): take the whole name
  // greedily, so "vintage closet of kamali store" keeps the full name.
  const strong = text.match(
    /\bfrom\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9 &'.\-]{2,44})\s+(?:stores?|shops?|boutiques?|web\s?sites?|sites?|storefronts?)\b/i
  );
  // Weaker terminal ("… closet / label / studio / atelier / collection"): lazy,
  // these words can also appear inside a name.
  const weak = strong
    ? null
    : text.match(
        /\bfrom\s+(?:the\s+|a\s+|an\s+)?([a-z0-9][a-z0-9 &'.\-]{2,44}?)\s+(?:closet|label|studio|atelier|collections?)\b/i
      );
  const candidate = (strong ?? weak)?.[1];
  if (!candidate) return undefined;
  const name = candidate
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^(?:the|a|an|my|some|their)\s+/i, "")
    // a colour/material the "from …" phrase dragged in ahead of the real name
    .replace(/^(?:black|white|red|blue|green|pink|beige|silk|cotton|linen|handloom|designer)\s+/i, "");
  if (
    name.length < 3 ||
    /^(this|that|online|local|nearby|any|some|other|good|best|cheap|there|here|somewhere)$/i.test(name)
  ) {
    return undefined;
  }
  return name.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/**
 * Pull a storefront domain a shopper typed directly — "from vintageclosetofkamali.com",
 * "on nykaafashion.com", "suqah.in". Returned lowercased, without protocol/www/path,
 * so the caller can `site:` it. Ignores our own infra + common non-store TLDs.
 */
export function extractDomainMention(text: string): string | undefined {
  const m = text
    .toLowerCase()
    .match(/\b((?:[a-z0-9](?:[a-z0-9-]{0,40}[a-z0-9])?\.)+(?:com|in|co\.in|net|org|shop|store))\b(?![a-z])/i);
  if (!m) return undefined;
  const domain = m[1].replace(/^www\./, "");
  if (/^(google|bing|facebook|instagram|youtube|wikipedia|reddit|gmail)\./.test(domain)) return undefined;
  return domain;
}

export function inferOccasion(text: string): string | undefined {
  for (const [pattern, occasion] of OCCASION_PATTERNS) {
    if (pattern.test(text)) return occasion;
  }
  return undefined;
}

export function looksLikeFootwear(text: string): boolean {
  return FOOTWEAR_PATTERN.test(text);
}

export function extractAudience(text: string): "women" | "men" | undefined {
  if (AUDIENCE_PATTERNS.women.test(text)) return "women";
  if (AUDIENCE_PATTERNS.men.test(text)) return "men";
  return undefined;
}

export function matchesCategory(productCategory: string, productText: string, targetCategory: string): boolean {
  const cat = targetCategory.trim().toLowerCase();
  if (!cat) return true;
  const prodCat = productCategory.toLowerCase();
  if (prodCat === cat || prodCat.includes(cat) || cat.includes(prodCat)) return true;
  if (cat === "bag" || cat === "bags") return productText.toLowerCase().includes("bag");
  if (cat === "shoe" || cat === "shoes") return prodCat === "footwear";
  if (cat === "jacket" || cat === "jackets") return prodCat === "outerwear";
  return false;
}
