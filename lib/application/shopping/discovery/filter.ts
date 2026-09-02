import type { Product } from "@/lib/domain/product";
import { isPurchasable } from "@/lib/domain/product";
import { budgetCeiling, budgetFloor, type ConstraintSet } from "@/lib/domain/shopping/intent";
import { productMatchesColor } from "@/lib/domain/shopping/intent-extras";
import { candidateHitsExclusion } from "@/lib/domain/chat/signals";

function hay(product: Product) {
  return `${product.name} ${product.brand ?? ""} ${product.description ?? ""} ${product.merchant ?? ""}`;
}

export function filterDiscoveredProducts(
  products: Product[],
  constraints: ConstraintSet,
  extraExclude: string[] = []
): Product[] {
  const exclude = [
    ...(constraints.excludedBrands ?? []),
    ...extraExclude,
  ]
    .map((item) => item.toLowerCase())
    .filter(Boolean);

  const ceiling = budgetCeiling(constraints);
  const floor = budgetFloor(constraints) ?? constraints.minPrice ?? 0;

  return products.filter((product) => {
    if (!isPurchasable(product)) return false;
    if (ceiling && product.price > ceiling) return false;
    if (floor && product.price < floor) return false;
    if (exclude.length && candidateHitsExclusion(hay(product), exclude)) return false;
    if (constraints.brands?.length && constraints.brand) {
      /* brand hard-filter happens in bind-intent */
    }
    const colorHay = `${hay(product)} ${(product.variants ?? []).flatMap((row) => row.options).join(" ")}`;
    if (constraints.colors?.length && !productMatchesColor(colorHay, constraints.colors)) {
      return false;
    }
    return true;
  });
}
