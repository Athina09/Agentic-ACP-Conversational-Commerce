import { describe, it, expect } from "vitest";
import { bindProductsToIntent, intentFitScore, keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import type { Product } from "@/lib/domain/product";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

const mockShoe: Product = {
  id: "test-shoe",
  name: "Classic Oxford Shoe",
  category: "footwear",
  price: 3499,
  mrp: 4999,
  occasion_tags: ["formal", "interview", "office"],
  description: "Genuine leather oxford",
  image_url: "",
  stock: 10,
  delivery_days: 3,
  rating: 4.5,
  review_count: 1200,
  cod: true,
  ships_from: "India",
  variants: [],
  source: "local",
  merchant: "ACP Mart",
};

const mockKurti: Product = {
  id: "test-kurti",
  name: "Cotton Kurti for Women",
  category: "ethnic",
  price: 449,
  mrp: 799,
  occasion_tags: ["casual", "office"],
  description: "Straight cut cotton kurti",
  image_url: "",
  stock: 20,
  delivery_days: 2,
  rating: 4.2,
  review_count: 500,
  cod: true,
  ships_from: "India",
  variants: [],
  source: "local",
  merchant: "ACP Mart",
};

describe("bindProductsToIntent", () => {
  it("returns shoes when user asks for shoes, not kurtis", () => {
    const constraints: ConstraintSet = {
      rawUtterance: "formal shoes for interview",
      searchQuery: "formal shoes",
      category: "footwear",
      productNoun: "shoes",
      occasion: "interview",
    };
    const result = bindProductsToIntent([mockShoe, mockKurti], constraints);
    expect(result.every((p) => p.category === "footwear")).toBe(true);
    expect(result.some((p) => p.id === "test-kurti")).toBe(false);
  });

  it("filters by gender when audience is specified", () => {
    const constraints: ConstraintSet = {
      rawUtterance: "women's kurti",
      searchQuery: "women kurti",
      audience: "women",
      productNoun: "kurta",
      category: "ethnic",
    };
    const result = bindProductsToIntent([mockShoe, mockKurti], constraints);
    expect(result.some((p) => p.id === "test-kurti")).toBe(true);
  });
});

describe("intentFitScore", () => {
  it("scores higher for matching occasion", () => {
    const constraints: ConstraintSet = {
      rawUtterance: "interview shoes",
      searchQuery: "formal shoes",
      occasion: "interview",
      productNoun: "shoes",
      category: "footwear",
    };
    const scoreWithOccasion = intentFitScore(mockShoe, constraints);
    const scoreWithout = intentFitScore(mockShoe, {
      ...constraints,
      occasion: undefined,
    });
    expect(scoreWithOccasion).toBeGreaterThan(scoreWithout);
  });
});

function grocery(overrides: Partial<Product>): Product {
  return {
    id: "p-test",
    name: "Amul Taaza 500 ml",
    category: "grocery",
    price: 29,
    mrp: 32,
    occasion_tags: ["grocery"],
    description: "Homogenised toned pouch",
    image_url: "",
    stock: 20,
    delivery_days: 1,
    rating: 4.5,
    review_count: 100,
    cod: true,
    ships_from: "Bengaluru",
    variants: [],
    source: "local",
    brand: "Amul",
    merchant: "ACP Mart",
    ...overrides,
  };
}

const milkAsk: ConstraintSet = {
  rawUtterance: "amul milk",
  searchQuery: "amul milk",
  productNoun: "milk",
  brand: "amul",
  category: "grocery",
};

describe("daily milk matching", () => {
  it("keeps Amul Taaza even when the title omits the word milk", () => {
    const taaza = grocery({ id: "p-taaza", name: "Amul Taaza 500 ml" });
    const iceCream = grocery({
      id: "p-ice",
      name: "Amul Ice Cream 500 ml",
      description: "Vanilla ice cream tub",
    });
    const result = bindProductsToIntent([taaza, iceCream], milkAsk);
    expect(result.map((row) => row.id)).toEqual(["p-taaza"]);
  });

  it("falls back to local milk when live listings are empty", () => {
    const local = grocery({ id: "p-amul-gold", name: "Amul Gold Full Cream Milk 500 ml" });
    const result = keepRelevantProducts([local], milkAsk);
    expect(result.some((row) => row.id === "p-amul-gold")).toBe(true);
  });

  it("prefers live milk over local when both bind", () => {
    const local = grocery({ id: "p-local", name: "Amul Gold Full Cream Milk 500 ml" });
    const live = grocery({
      id: "p-live",
      name: "Amul Taaza 500 ml",
      source: "quickcommerce",
      merchant: "Blinkit",
    });
    const result = keepRelevantProducts([local, live], milkAsk);
    expect(result.every((row) => row.source && row.source !== "local")).toBe(true);
    expect(result.map((row) => row.id)).toEqual(["p-live"]);
  });
});

describe("laptop matching", () => {
  it("does not bind ACP Mart shirts when the shopper asked for a laptop", () => {
    const shirt: Product = {
      ...mockShoe,
      id: "p-shirt",
      name: "Men's Formal Cotton Shirt",
      category: "clothing",
      price: 999,
      source: "local",
      merchant: "ACP Mart India",
    };
    const laptop: Product = {
      ...mockShoe,
      id: "qc-flipkart-hp",
      name: "HP 15s Intel Core i5 8GB RAM",
      category: "electronics",
      price: 42990,
      source: "quickcommerce",
      merchant: "Flipkart",
      brand: "HP",
    };
    const constraints: ConstraintSet = {
      rawUtterance: "recommend me a good laptop based on my needs",
      searchQuery: "laptop",
      productNoun: "laptop",
      category: "electronics",
    };
    const result = keepRelevantProducts([shirt, laptop], constraints);
    expect(result.map((row) => row.id)).toEqual(["qc-flipkart-hp"]);
  });

  it("keeps iPhones when the shopper asked for a phone, not only laptops", () => {
    const phone: Product = {
      ...mockShoe,
      id: "qc-flipkart-iphone",
      name: "Apple iPhone 16 Pro Max 256GB",
      category: "electronics",
      price: 149900,
      source: "quickcommerce",
      merchant: "Flipkart",
      brand: "Apple",
    };
    const laptop: Product = {
      ...mockShoe,
      id: "qc-flipkart-hp",
      name: "HP 15s Intel Core i5 8GB RAM",
      category: "electronics",
      price: 42990,
      source: "quickcommerce",
      merchant: "Flipkart",
      brand: "HP",
    };
    const constraints: ConstraintSet = {
      rawUtterance: "iphone",
      searchQuery: "iphone phone",
      productNoun: "phone",
      category: "electronics",
    };
    const result = keepRelevantProducts([phone, laptop], constraints);
    expect(result.map((row) => row.id)).toContain("qc-flipkart-iphone");
    expect(result.map((row) => row.id)).not.toContain("qc-flipkart-hp");
  });

  it("does not treat a bag with a laptop sleeve as a laptop", () => {
    const bag: Product = {
      ...mockShoe,
      id: "p-leather-bag",
      name: "Leather Commuter Messenger Bag",
      category: "accessories",
      description: "Premium top-grain leather messenger bag with dedicated laptop sleeve.",
      source: "local",
      merchant: "ACP Mart India",
    };
    const result = keepRelevantProducts([bag], {
      rawUtterance: "recommend me a good laptop based on my needs",
      searchQuery: "laptop",
      productNoun: "laptop",
      category: "electronics",
    });
    expect(result).toEqual([]);
  });

  it("keeps sofas for a furniture ask from Quick Commerce and SERP", () => {
    const sofa: Product = {
      ...mockShoe,
      id: "qc-sofa",
      name: "3 Seater Fabric Sofa",
      category: "home",
      price: 18999,
      source: "quickcommerce",
      merchant: "Amazon",
    };
    const webTable: Product = {
      ...mockShoe,
      id: "web-table",
      name: "Solid Wood Dining Table",
      category: "home",
      price: 12999,
      source: "websearch",
      merchant: "Flipkart",
    };
    const result = keepRelevantProducts([sofa, webTable, mockKurti], {
      rawUtterance: "suggest good sort of furniture for me",
      searchQuery: "furniture",
      productNoun: "furniture",
      category: "home",
    });
    expect(result.map((row) => row.id)).toEqual(expect.arrayContaining(["qc-sofa", "web-table"]));
    expect(result.map((row) => row.id)).not.toContain("test-kurti");
  });

  it("keeps QC earbuds for an earphones ask and drops unrelated fashion", () => {
    const buds: Product = {
      ...mockShoe,
      id: "qc-buds",
      name: "boAt Airdopes 131 Bluetooth Earbuds",
      category: "electronics",
      price: 899,
      source: "quickcommerce",
      merchant: "Amazon",
    };
    const result = keepRelevantProducts([buds, mockKurti], {
      rawUtterance: "top 10 bluetooth earphones under 2000",
      searchQuery: "bluetooth earphones",
      productNoun: "earbuds",
      category: "electronics",
      maxPrice: 2000,
      priceIntent: "cap",
    });
    expect(result.map((row) => row.id)).toEqual(["qc-buds"]);
  });

  it("does not substitute a local hiking shoe for a Converse ask", () => {
    const localHike: Product = {
      ...mockShoe,
      id: "local-trailgrip",
      name: "TrailGrip Hiking Shoes",
      source: "local",
      merchant: "ACP Mart India",
    };
    const result = keepRelevantProducts([localHike], {
      rawUtterance: "converse shoes with blue color with star",
      searchQuery: "converse blue star shoes",
      productNoun: "shoes",
      brand: "converse",
      category: "footwear",
      colors: ["blue"],
    });
    expect(result).toEqual([]);
  });

  it("treats Chuck Taylor All Star as Converse", () => {
    const chuck: Product = {
      ...mockShoe,
      id: "qc-amazon-chuck",
      name: "Unisex Chuck Taylor All Star Malden Street Black Mid Top Sneaker",
      category: "footwear",
      price: 4499,
      source: "quickcommerce",
      merchant: "Amazon",
      brand: "",
    };
    const result = keepRelevantProducts([chuck], {
      rawUtterance: "converse shoes",
      searchQuery: "converse shoes",
      productNoun: "shoes",
      brand: "converse",
      category: "footwear",
    });
    expect(result.map((row) => row.id)).toEqual(["qc-amazon-chuck"]);
  });
});
