import { describe, expect, it } from "vitest";
import { extractBudgetConstraint } from "@/lib/agent/budget-constraint";
import { checkBudgetCompliance } from "@/lib/checkout/budget-guardrail";
import type { UcpCheckoutSession } from "@/lib/domain/checkout/types";

describe("Budget Constraint Extraction", () => {
  it("extracts budget constraint from 'under ₹2000'", () => {
    const constraint = extractBudgetConstraint("I want a jacket under ₹2000");
    expect(constraint).not.toBeNull();
    expect(constraint?.value).toBe(2000);
    expect(constraint?.type).toBe("budget_max");
    expect(constraint?.currency).toBe("INR");
  });

  it("extracts budget constraint from 'keep it below 2k'", () => {
    const constraint = extractBudgetConstraint("keep it below 2k");
    expect(constraint).not.toBeNull();
    expect(constraint?.value).toBe(2000);
  });

  it("extracts budget constraint from 'limit of ₹1500'", () => {
    const constraint = extractBudgetConstraint("limit of 1500");
    expect(constraint).not.toBeNull();
    expect(constraint?.value).toBe(1500);
  });
});

describe("Budget Guardrail Compliance", () => {
  const mockSession = (subtotalRupees: number, shippingRupees: number): UcpCheckoutSession => ({
    ucp: {
      version: "2026-04-08",
      capabilities: {},
      payment_handlers: {},
    },
    id: "chk_test123",
    status: "ready_for_complete",
    messages: [],
    currency: "INR",
    line_items: [
      {
        id: "li_1",
        item: { id: "p1", title: "Test Jacket", price: subtotalRupees },
        quantity: 1,
        totals: [{ type: "total", amount: subtotalRupees * 100 }],
      },
    ],
    totals: [
      { type: "subtotal", amount: subtotalRupees * 100 },
      { type: "shipping", amount: shippingRupees * 100 },
      { type: "tax", amount: 0 },
      { type: "total", amount: (subtotalRupees + shippingRupees) * 100 },
    ],
    links: [],
    payment: { instruments: [] },
  });

  it("passes compliance when total is within budget limit", () => {
    const constraint = extractBudgetConstraint("under ₹2000")!;
    const session = mockSession(1800, 49); // Total = 1849 <= 2000
    const result = checkBudgetCompliance(session, constraint);

    expect(result.withinBudget).toBe(true);
    expect(result.overage).toBe(0);
    expect(result.total).toBe(1849);
  });

  it("flags overage and offers shipping resolution when shipping pushes total over budget", () => {
    const constraint = extractBudgetConstraint("under ₹2000")!;
    const session = mockSession(1980, 49); // Total = 2029 > 2000 (subtotal 1980 <= 2000)
    const result = checkBudgetCompliance(session, constraint);

    expect(result.withinBudget).toBe(false);
    expect(result.overage).toBe(29);
    expect(result.total).toBe(2029);
    expect(result.qualifiedShippingOption).toBeDefined();
    expect(result.qualifiedShippingOption?.name).toBe("Standard Free Shipping");
    expect(result.qualifiedShippingOption?.totalWithOption).toBe(1980);
    expect(result.resolutionActions.some((a) => a.type === "switch_shipping")).toBe(true);
  });

  it("flags overage with dead-end resolution actions when subtotal alone exceeds budget", () => {
    const constraint = extractBudgetConstraint("under ₹2000")!;
    const session = mockSession(2150, 49); // Total = 2199 > 2000 (subtotal 2150 > 2000)
    const result = checkBudgetCompliance(session, constraint);

    expect(result.withinBudget).toBe(false);
    expect(result.overage).toBe(199);
    expect(result.total).toBe(2199);
    expect(result.qualifiedShippingOption).toBeUndefined();
    expect(result.resolutionActions.some((a) => a.type === "adjust_budget")).toBe(true);
    expect(result.resolutionActions.some((a) => a.type === "drop_item")).toBe(true);
  });
});
