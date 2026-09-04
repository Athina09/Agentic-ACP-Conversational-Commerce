import type { TurnSignals } from "@/lib/domain/chat/signals";

export type DiscoverMemory = {
  lookingFor?: string;
  lastPicks?: string[];
  lastOrder?: string;
  pastChats?: string[];
  typicalBudget?: number;
  brands?: string[];
  likesValue?: boolean;
  likesSpeed?: boolean;
  occasions?: string[];
  nouns?: string[];
  wantsEveryday?: boolean;
  depth?: "new" | "warming" | "growing" | "deep";
  historyTurns?: number;
  facts?: string[];
  snippets?: {
    personality?: string;
    title: string;
    lookingFor?: string;
    lastUser?: string;
    lastAssistant?: string;
  }[];
  conversations?: { personality?: string; title: string; lookingFor?: string }[];
  recentPicks?: { id: string; name: string; price: number }[];
  purchases?: { id: string; name: string; price: number; brand?: string; category?: string }[];
  excludedBrands?: string[];
  colors?: string[];
  sizes?: string[];
  styles?: string[];
  language?: string;
  signals?: TurnSignals;
};
