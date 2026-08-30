import type { Product } from "@/lib/domain/product";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import { selectCandidates } from "@/lib/domain/shopping/candidates";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { BundleConstraintSet } from "@/lib/agent/bundle-intent";
import { getLocalProducts } from "@/lib/infrastructure/persistence/catalog";

export interface BundleItemResult {
  category: string;
  product: Product;
  candidate: Candidate;
  reasoning: string;
}

export interface BundleResult {
  items: BundleItemResult[];
  totalCost: number;
  budgetRemaining: number;
  budgetMax?: number;
  notes?: string;
}

export async function composeBundle(
  constraints: BundleConstraintSet
): Promise<BundleResult> {
  const categories = constraints.requiredCategories;
  const maxBudget = constraints.totalBudget;

  // 1. Fetch candidates per category
  const categoryCandidatesMap: Record<string, Candidate[]> = {};

  for (const category of categories) {
    const searchConstraints: ConstraintSet = {
      category,
      occasion: constraints.occasion,
      audience: constraints.audience,
      maxPrice: maxBudget,
      searchQuery: `${constraints.audience || ""} ${constraints.occasion || ""} ${category}`.trim(),
      rawUtterance: constraints.rawUtterance,
    };

    try {
      const catalogResult = await searchMerchantCatalog(searchConstraints);
      const pool = catalogResult.products.length > 0 ? catalogResult.products : getLocalProducts();
      const candidates = selectCandidates(pool, searchConstraints, 10);
      categoryCandidatesMap[category] = candidates;
    } catch {
      categoryCandidatesMap[category] = [];
    }
  }

  // 2. Budget Allocation Strategy (Greedy)
  const selectedItems: BundleItemResult[] = [];
  const skippedCategories: string[] = [];
  let remainingBudget = maxBudget ?? Number.MAX_SAFE_INTEGER;

  for (let i = 0; i < categories.length; i++) {
    const category = categories[i];
    const candidates = categoryCandidatesMap[category] || [];

    if (candidates.length === 0) {
      skippedCategories.push(category);
      continue;
    }

    // Calculate minimum cost needed for subsequent categories (i + 1 to N - 1)
    let minCostRemainingSubsequent = 0;
    for (let j = i + 1; j < categories.length; j++) {
      const nextCategory = categories[j];
      const nextCandidates = categoryCandidatesMap[nextCategory] || [];
      if (nextCandidates.length > 0) {
        const minPrice = Math.min(...nextCandidates.map((c) => c.product.price));
        minCostRemainingSubsequent += minPrice;
      }
    }

    // Find best-ranked candidate for this category that leaves enough room for remaining categories
    let chosen: Candidate | null = null;
    for (const candidate of candidates) {
      if (maxBudget === undefined || candidate.product.price + minCostRemainingSubsequent <= remainingBudget) {
        chosen = candidate;
        break; // Candidates are already sorted by rank/score descending
      }
    }

    // If no candidate fits leaving room for subsequent categories, try picking the cheapest candidate that fits current remaining budget
    if (!chosen && maxBudget !== undefined) {
      const candidatesByPrice = [...candidates].sort((a, b) => a.product.price - b.product.price);
      if (candidatesByPrice[0] && candidatesByPrice[0].product.price <= remainingBudget) {
        chosen = candidatesByPrice[0];
      }
    }

    if (chosen) {
      remainingBudget -= chosen.product.price;
      selectedItems.push({
        category,
        product: chosen.product,
        candidate: chosen,
        reasoning: chosen.reasoning,
      });
    } else {
      skippedCategories.push(category);
    }
  }

  const totalCost = selectedItems.reduce((acc, item) => acc + item.product.price, 0);
  const budgetRemaining = maxBudget !== undefined ? Math.max(0, maxBudget - totalCost) : 0;

  const notesParts: string[] = [];
  if (skippedCategories.length > 0) {
    notesParts.push(
      `Skipped ${skippedCategories.join(", ")} to stay within ${
        maxBudget ? `₹${maxBudget}` : "budget"
      }`
    );
  } else if (maxBudget !== undefined) {
    notesParts.push(`Selected ${selectedItems.length} items within your ₹${maxBudget} budget`);
  }

  return {
    items: selectedItems,
    totalCost,
    budgetRemaining,
    budgetMax: maxBudget,
    notes: notesParts.length > 0 ? notesParts.join(". ") : undefined,
  };
}
