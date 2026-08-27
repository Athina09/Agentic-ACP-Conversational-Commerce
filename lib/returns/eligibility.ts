import type { UcpCheckoutSession } from "@/lib/domain/checkout/types";
import { getProductById } from "@/lib/infrastructure/persistence/catalog";
import { inferCategory } from "@/lib/domain/taxonomy";
import type { ReturnEligibility } from "@/lib/returns/types";

export const RETURN_WINDOW_DAYS = 7;

export const NON_RETURNABLE_CATEGORIES = new Set([
  "beauty",
  "skincare",
  "makeup",
  "grocery",
  "food",
  "innerwear",
  "hygiene",
]);

export function isCategoryReturnable(category?: string, productName?: string): { returnable: boolean; reason?: string } {
  const cat = (category || inferCategory(productName || "") || "").toLowerCase().trim();
  if (NON_RETURNABLE_CATEGORIES.has(cat)) {
    return {
      returnable: false,
      reason: `Items in '${cat}' category are non-returnable for hygiene and safety reasons.`,
    };
  }

  if (/\b(lipstick|serum|makeup|perfume|skincare|moisturizer|shampoo|nykaa|milk|atta|dal|rice|bread|egg|curd|paneer|oil|ghee)\b/i.test(productName || "")) {
    return {
      returnable: false,
      reason: `This item is non-returnable for hygiene and perishable reasons.`,
    };
  }

  return { returnable: true };
}

export function checkReturnEligibility(
  orderId: string,
  itemId: string,
  session?: UcpCheckoutSession | null,
  simulatedAgeDays?: number
): ReturnEligibility {
  if (!session) {
    return {
      eligible: false,
      reason: `Order #${orderId} was not found.`,
    };
  }

  if (session.status !== "completed") {
    return {
      eligible: false,
      reason: `Order #${orderId} is ${session.status}. Only completed orders can be returned or exchanged.`,
    };
  }

  const lineItem = session.line_items.find(
    (li) => li.item.id === itemId || li.id === itemId || li.item.title.toLowerCase().includes(itemId.toLowerCase())
  );

  if (!lineItem) {
    return {
      eligible: false,
      reason: `Item '${itemId}' was not found in Order #${orderId}.`,
    };
  }

  const catalogProduct = getProductById(lineItem.item.id);
  const categoryCheck = isCategoryReturnable(
    catalogProduct?.category,
    lineItem.item.title
  );

  if (!categoryCheck.returnable) {
    return {
      eligible: false,
      reason: categoryCheck.reason || "This item is marked as non-returnable.",
    };
  }

  // Return Window Age Check
  if (simulatedAgeDays !== undefined && simulatedAgeDays > RETURN_WINDOW_DAYS) {
    return {
      eligible: false,
      reason: `Return window of ${RETURN_WINDOW_DAYS} days has expired for this order.`,
      returnWindowDays: RETURN_WINDOW_DAYS,
    };
  }

  return {
    eligible: true,
    returnWindowDays: RETURN_WINDOW_DAYS,
  };
}
