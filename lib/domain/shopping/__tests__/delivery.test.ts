import { describe, it, expect } from "vitest";
import { parseDeliverByDate, arrivesBy } from "@/lib/domain/shopping/delivery";

describe("parseDeliverByDate", () => {
  const now = new Date(2026, 7, 26);

  it("parses '28 August'", () => {
    const result = parseDeliverByDate("need it by 28 August", now);
    expect(result?.getDate()).toBe(28);
    expect(result?.getMonth()).toBe(7);
  });

  it("parses 'Aug 28th'", () => {
    const result = parseDeliverByDate("deliver by Aug 28th", now);
    expect(result?.getDate()).toBe(28);
  });

  it("returns undefined for no date", () => {
    expect(parseDeliverByDate("just shoes", now)).toBeUndefined();
  });
});

describe("arrivesBy", () => {
  it("returns true if product ETA is before deadline", () => {
    const product = { eta: "10 min", delivery_days: 1 };
    const deadline = new Date(2026, 7, 27);
    expect(arrivesBy(product, deadline, new Date(2026, 7, 26))).toBe(true);
  });
});
