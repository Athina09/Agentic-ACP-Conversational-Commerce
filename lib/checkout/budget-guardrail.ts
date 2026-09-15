import type { UcpCheckoutSession } from "@/lib/domain/checkout/types";
import type { BudgetConstraint } from "@/lib/agent/budget-constraint";

export interface ShippingResolutionOption {
  id: string;
  name: string;
  shippingAmount: number;
  totalWithOption: number;
}

export interface BudgetCheckResult {
  withinBudget: boolean;
  overage: number;
  total: number;
  subtotal: number;
  shipping: number;
  constraint: BudgetConstraint;
  qualifiedShippingOption?: ShippingResolutionOption;
  resolutionActions: Array<{
    type: "switch_shipping" | "view_candidates" | "adjust_budget" | "drop_item";
    label: string;
  }>;
}

export function checkBudgetCompliance(
  session: UcpCheckoutSession,
  constraint: BudgetConstraint
): BudgetCheckResult {
  const totalObj = session.totals?.find((t) => t.type === "total");
  const subtotalObj = session.totals?.find((t) => t.type === "subtotal");
  const shippingObj = session.totals?.find((t) => t.type === "shipping");

  const total = totalObj ? totalObj.amount / 100 : 0;
  const subtotal = subtotalObj ? subtotalObj.amount / 100 : 0;
  const shipping = shippingObj ? shippingObj.amount / 100 : 0;

  const maxAllowed = constraint.value;
  const withinBudget = total <= maxAllowed;
  const overage = withinBudget ? 0 : Math.round((total - maxAllowed) * 100) / 100;

  const qualifiedShippingOption: ShippingResolutionOption | undefined = undefined;
  const resolutionActions: BudgetCheckResult["resolutionActions"] = [];

  if (!withinBudget) {
    resolutionActions.push({
      type: "view_candidates",
      label: "See other options",
    });

    if (!qualifiedShippingOption) {
      resolutionActions.push({
        type: "adjust_budget",
        label: "Raise budget limit",
      });
      resolutionActions.push({
        type: "drop_item",
        label: "Drop item",
      });
    }
  }

  return {
    withinBudget,
    overage,
    total,
    subtotal,
    shipping,
    constraint,
    qualifiedShippingOption,
    resolutionActions,
  };
}
