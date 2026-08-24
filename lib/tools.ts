/**
 * ACP tool schemas the shopping agent can call.
 * Catalog tools map to UCP catalog search / lookup.
 */

export type ToolSchema = {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
};

export const tools: ToolSchema[] = [
  {
    name: "search_catalog",
    description:
      "Search the Indian UCP merchant catalog (INR, GST-inclusive). Uses official catalog.search, not site scraping.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "ACP search keywords from parsed buyer intent" },
        category: { type: "string" },
        maxPrice: { type: "number", description: "Max price in rupees" },
      },
      required: ["query"],
    },
  },
  {
    name: "lookup_catalog",
    description: "Resolve product IDs from a prior UCP catalog search.",
    parameters: {
      type: "object",
      properties: {
        ids: { type: "array", items: { type: "string" } },
      },
      required: ["ids"],
    },
  },
];
