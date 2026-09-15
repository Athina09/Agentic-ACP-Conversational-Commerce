import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { searchQuickCommerceCatalog } from "@/lib/infrastructure/merchants/quickcommerce";

beforeEach(() => {
  vi.stubEnv("QUICKCOMMERCE_ENABLED", "true");
  vi.stubEnv("QUICKCOMMERCE_API_KEY", "test-key");
  vi.stubEnv("QUICKCOMMERCE_PLATFORMS", "Amazon,Flipkart");
  (globalThis as { __ttlCache?: Map<string, unknown> }).__ttlCache?.clear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Quick Commerce upstream failures", () => {
  it("surfaces exhausted credits instead of caching an empty catalogue", async () => {
    const fetcher = vi.fn(async () => new Response("{}", { status: 402 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(searchQuickCommerceCatalog("laptop", "electronics"))
      .rejects.toThrow("HTTP 402");
    await expect(searchQuickCommerceCatalog("laptop", "electronics"))
      .rejects.toThrow("HTTP 402");
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("keeps successful merchant results when the other platform fails", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
      if (url.searchParams.get("platform") === "Flipkart") {
        return new Response("{}", { status: 402 });
      }
      return Response.json({ data: { products: [{
        id: "real", name: "Laptop 32 GB", offer_price: 65000,
        available: true, deeplink: "https://www.amazon.in/dp/example",
      }] } });
    }));
    const products = await searchQuickCommerceCatalog("laptop", "electronics");
    expect(products).toHaveLength(1);
    expect(products[0].name).toBe("Laptop 32 GB");
  });
});
