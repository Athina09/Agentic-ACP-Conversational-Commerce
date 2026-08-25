import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

export type ChatMessage =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      reply?: string;
      constraints?: ConstraintSet;
      candidates?: Candidate[];
      followUps?: string[];
      error?: string;
      compareView?: boolean;
    }
  | { id: string; role: "loading" };
