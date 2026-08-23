import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";

export type ChatMessage =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      constraints?: ConstraintSet;
      candidates?: Candidate[];
      error?: string;
    }
  | { id: string; role: "loading" };
