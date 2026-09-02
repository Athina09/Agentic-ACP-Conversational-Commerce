import type { Product, ProductVariant } from "@/lib/domain/product";

const DUMMYJSON = "https://dummyjson.com";
const USD_INR = 83;

type DummyProduct = {
  id: number;
  title: string;
  description: string;
  category: string;
  price: number;
  discountPercentage?: number;
  rating?: number;
  stock?: number;
  tags?: string[];
  brand?: string;
  images?: string[];
  thumbnail?: string;
};

const SHIPS_FROM: Record<string, string> = {
  "mens-shoes": "Agra",
  "womens-shoes": "Agra",
  "mens-shirts": "Tiruppur",
  tops: "Tiruppur",
  "womens-dresses": "Surat",
  "womens-jewellery": "Delhi",
  "mens-watches": "Noida",
  "womens-watches": "Noida",
  "womens-bags": "Bengaluru",
  sunglasses: "Mumbai",
  fragrances: "Mumbai",
  beauty: "Mumbai",
};

function toINR(usd: number): number {
  return Math.max(199, Math.round(usd * USD_INR));
}

function mapCategory(raw: string): string {
  if (/(laptop|phone|smartphone|tablet|iphone|electronics)/i.test(raw)) return "electronics";
  if (/(shoe|slipper)/i.test(raw)) return "footwear";
  if (/(jewellery|jewelry)/i.test(raw)) return "jewellery";
  if (/(dress|gown)/i.test(raw)) return "ethnic";
  if (/(watch|bag|sunglass|fragrance|beauty)/i.test(raw)) return "accessories";
  if (/(shirt|top|clothing)/i.test(raw)) return "clothing";
  return raw || "clothing";
}

function occasionTags(product: DummyProduct): string[] {
  const tags = new Set<string>(product.tags ?? []);
  const blob = `${product.title} ${product.category} ${(product.tags ?? []).join(" ")}`.toLowerCase();
  if (/(shirt|formal|watch|leather)/i.test(blob)) {
    tags.add("office");
    tags.add("formal");
    tags.add("interview");
  }
  if (/(dress|gown|jewellery|earring)/i.test(blob)) {
    tags.add("festive");
    tags.add("wedding");
    tags.add("diwali");
  }
  if (/(shoe|sneaker|slipper)/i.test(blob)) {
    tags.add("casual");
    tags.add("college");
  }
  if (/(bag|sunglass|travel)/i.test(blob)) {
    tags.add("travel");
    tags.add("casual");
  }
  return Array.from(tags);
}

function variantsFor(category: string): ProductVariant[] {
  if (category === "footwear") {
    return [
      { type: "color", options: ["Black", "Brown"] },
      { type: "size", options: ["6", "7", "8", "9", "10"] },
    ];
  }
  if (category === "clothing" || category === "ethnic") {
    return [
      { type: "color", options: ["As shown"] },
      { type: "size", options: ["S", "M", "L", "XL"] },
    ];
  }
  return [{ type: "color", options: ["As shown"] }];
}

export function mapDummyProduct(raw: DummyProduct): Product {
  const price = toINR(raw.price);
  const discount = Math.max(0, raw.discountPercentage ?? 0);
  const mrp = discount > 0 ? Math.round(price / (1 - Math.min(discount, 70) / 100)) : Math.round(price * 1.4);
  const image = raw.images?.[0] || raw.thumbnail || "";
  const category = mapCategory(raw.category);

  return {
    id: `dj-${raw.id}`,
    name: raw.title,
    category,
    price,
    mrp,
    occasion_tags: occasionTags(raw),
    description: raw.description,
    image_url: image,
    stock: raw.stock ?? 10,
    delivery_days: (raw.id % 4) + 2,
    rating: Number((raw.rating ?? 4.1).toFixed(1)),
    review_count: 200 + (raw.id % 50) * 37,
    cod: price <= 8000,
    ships_from: SHIPS_FROM[raw.category] ?? "Bengaluru",
    variants: variantsFor(category),
    source: "dummyjson",
    merchant: raw.brand ? `${raw.brand} via DummyJSON` : "DummyJSON merchant",
  };
}

export function merchantSearchTerms(utterance: string, category?: string): {
  query: string;
  categories: string[];
} {
  const text = utterance.toLowerCase();
  const categories: string[] = [];

  if (
    /(laptop|notebook|macbook|chromebook|coding)/i.test(text) ||
    (category === "electronics" && !/(iphone|phone|smartphone|mobile|pixel|galaxy)/i.test(text))
  ) {
    categories.push("laptops");
  }
  if (/(iphone|phone|smartphone|mobile|pixel|galaxy)/i.test(text)) {
    categories.push("smartphones");
  }
  if (/(kurta|shirt|formal shirt|formals)/i.test(text) || category === "clothing") {
    categories.push("mens-shirts");
  }
  if (/(saree|sari|lehenga|dress|gown|festive|diwali|navratri)/i.test(text) || category === "ethnic") {
    categories.push("womens-dresses");
  }
  if (/(jhumka|earring|jewellery|jewelry)/i.test(text) || category === "jewellery") {
    categories.push("womens-jewellery");
  }
  if (
    /(shoe|oxford|derby|loafer|sneaker|hiker|boot)/i.test(text) ||
    category === "footwear"
  ) {
    categories.push("mens-shoes", "womens-shoes");
  }
  if (/(chappal|kolhapuri|slipper|sandal|bellies)/i.test(text)) {
    categories.push("womens-shoes");
  }
  if (/(watch)/i.test(text) || category === "accessories") {
    categories.push("mens-watches", "womens-watches");
  }
  if (/(bag|backpack|daypack)/i.test(text)) {
    categories.push("womens-bags");
  }
  if (/(sunglass|umbrella|monsoon)/i.test(text)) {
    categories.push("sunglasses");
  }

  const query = utterance
    .replace(/(under|below|less than|within|budget of)\s*(?:rs\.?|₹)?\s*[\d,]+k?/gi, "")
    .replace(/\b(for|an|the|a|with|tomorrow|delivery|kal|diwali|monsoon)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  return { query: query || "shirt", categories: Array.from(new Set(categories)) };
}

async function fetchJson<T>(url: string): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchDummyJsonProducts(input: {
  query: string;
  categories: string[];
}): Promise<Product[]> {
  const tasks: Promise<DummyProduct[] | null>[] = [
    fetchJson<{ products?: DummyProduct[] }>(
      `${DUMMYJSON}/products/search?q=${encodeURIComponent(input.query)}&limit=20`
    ).then((data) => data?.products ?? null),
  ];

  for (const category of input.categories.slice(0, 3)) {
    tasks.push(
      fetchJson<{ products?: DummyProduct[] }>(
        `${DUMMYJSON}/products/category/${encodeURIComponent(category)}`
      ).then((data) => data?.products ?? null)
    );
  }

  const batches = await Promise.all(tasks);
  const seen = new Set<number>();
  const products: Product[] = [];

  for (const batch of batches) {
    if (!batch) continue;
    for (const raw of batch) {
      if (seen.has(raw.id)) continue;
      seen.add(raw.id);
      products.push(mapDummyProduct(raw));
    }
  }

  return products;
}
