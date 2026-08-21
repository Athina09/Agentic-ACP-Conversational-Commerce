/**
 * LLM tool / function schemas for the shopping agent.
 * Wired up on Day 2 — keep this file as the single source of tool definitions.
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

export const tools: ToolSchema[] = [];
