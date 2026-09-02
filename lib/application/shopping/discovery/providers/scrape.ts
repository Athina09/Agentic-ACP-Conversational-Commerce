import { logger } from "@/lib/infrastructure/logger";
import type { Product } from "@/lib/domain/product";
import type { ProductProvider } from "@/lib/application/shopping/discovery/types";

/**
 * Replaceable scrape adapter. Disabled by default.
 * Never bypasses CAPTCHAs, logins, or robots.txt.
 */
export const scrapeProvider: ProductProvider = {
  id: "scrape",
  enabled: () => process.env.PRODUCT_SCRAPE_ENABLED?.trim().toLowerCase() === "true",
  async search(): Promise<Product[]> {
    logger.info({ provider: "scrape" }, "scrape provider skipped (disabled or not implemented)");
    return [];
  },
};
