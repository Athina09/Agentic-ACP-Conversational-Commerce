import {
  checkAvailability,
  getProduct,
  searchProducts,
} from "../lib/infrastructure/persistence/catalog";

console.log("=== Testing Merchant Catalogue Feed ===");

// 1. Test searchProducts({ category: "bag", maxPrice: 3000 })
console.log("\n1. Testing searchProducts({ category: 'bag', maxPrice: 3000 }):");
const bagResults = searchProducts({ category: "bag", maxPrice: 3000 });
console.log(`Found ${bagResults.length} matching products under ₹3000:`);
bagResults.forEach((p) => {
  console.log(` - [${p.id}] ${p.name} (₹${p.price}) | Category: ${p.category} | Stock: ${p.stock} | Occasion Tags: [${p.occasion_tags.join(", ")}]`);
});

// Assert bagResults has items and all prices <= 3000
if (bagResults.length === 0) {
  throw new Error("FAIL: Expected at least 1 bag result, found none!");
}
if (bagResults.some((p) => p.price > 3000)) {
  throw new Error("FAIL: Found item exceeding maxPrice 3000!");
}
console.log("-> PASS: searchProducts filtering by category and maxPrice succeeded.");

// 2. Test getProduct(id)
console.log("\n2. Testing getProduct(id):");
const existing = getProduct("p-rain-poncho");
const nonExisting = getProduct("p-nonexistent");
console.log(` - getProduct('p-rain-poncho'): ${existing ? existing.name : "undefined"}`);
console.log(` - getProduct('p-nonexistent'): ${nonExisting ? nonExisting.name : "undefined"}`);

if (!existing || existing.id !== "p-rain-poncho") {
  throw new Error("FAIL: getProduct failed for existing product!");
}
if (nonExisting !== undefined) {
  throw new Error("FAIL: getProduct should return undefined for missing product!");
}
console.log("-> PASS: getProduct function works correctly.");

// 3. Test checkAvailability(id, qty)
console.log("\n3. Testing checkAvailability(id, qty):");
const availOk = checkAvailability("p-rain-poncho", 5);
const availExceeded = checkAvailability("p-rain-poncho", 500);
console.log(` - checkAvailability('p-rain-poncho', 5): ${availOk}`);
console.log(` - checkAvailability('p-rain-poncho', 500): ${availExceeded}`);

if (!availOk || availExceeded) {
  throw new Error("FAIL: checkAvailability stock validation failed!");
}
console.log("-> PASS: checkAvailability function works correctly.");

// 4. Test incomplete attribute visibility behavior
console.log("\n4. Testing incomplete attribute feed visibility:");
const incompleteItem = getProduct("p-incomplete-bag");
console.log(` - Incomplete product '${incompleteItem?.name}' stock: ${incompleteItem?.stock}`);
console.log(` - Occasion tags: [${incompleteItem?.occasion_tags?.join(", ")}]`);

const occasionFiltered = searchProducts({ category: "bag", maxPrice: 3000, occasion: "office" });
const includesIncomplete = occasionFiltered.some((p) => p.id === "p-incomplete-bag");
console.log(` - Included in general bag search: ${bagResults.some((p) => p.id === "p-incomplete-bag")}`);
console.log(` - Included in occasion-filtered ('office') search: ${includesIncomplete}`);

if (includesIncomplete) {
  throw new Error("FAIL: Item with incomplete attributes should not match occasion search!");
}
console.log("-> PASS: Incomplete attribute feed item is correctly invisible to occasion constraint search despite being in stock.");

console.log("\n=== ALL CATALOGUE TESTS PASSED ===");
