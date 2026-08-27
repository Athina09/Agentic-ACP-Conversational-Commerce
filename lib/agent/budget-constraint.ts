import { parseBudget } from "@/lib/domain/shopping/intent";
import { UCP_CURRENCY } from "@/lib/domain/checkout/types";

export interface BudgetConstraint {
  type: "budget_max";
  value: number;
  currency: string;
  statedAt: number;
}

export function extractBudgetConstraint(
  utterance: string,
  currency: string = UCP_CURRENCY
): BudgetConstraint | null {
  const budget = parseBudget(utterance);
  if (!budget || !budget.maxPrice) {
    // Additional regex check for phrases like "keep it below 2k", "limit of 2000", etc.
    const text = utterance.toLowerCase();
    const limitMatch = text.match(/(?:limit|cap|ceiling)\s*(?:of|is|to)?\s*(?:rs\.?|inr|₹)?\s*(\d+(?:\.\d+)?)\s*(k)?\b/i);
    if (limitMatch) {
      const num = parseFloat(limitMatch[1]);
      const value = limitMatch[2] ? Math.round(num * 1000) : Math.round(num);
      if (value > 0) {
        return {
          type: "budget_max",
          value,
          currency,
          statedAt: Date.now(),
        };
      }
    }
    return null;
  }

  return {
    type: "budget_max",
    value: budget.maxPrice,
    currency,
    statedAt: Date.now(),
  };
}
