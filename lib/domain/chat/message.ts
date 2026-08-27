import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { BundleResult } from "@/lib/agent/compose-bundle";
import type { ReturnRequest } from "@/lib/returns/types";

export type ChatMessage =
  | { id: string; role: "user"; text: string }
  | {
      id: string;
      role: "assistant";
      reply?: string;
      constraints?: ConstraintSet;
      candidates?: Candidate[];
      bundle?: BundleResult;
      returnRequest?: ReturnRequest;
      followUps?: string[];
      error?: string;
      compareView?: boolean;
    }
  | { id: string; role: "loading" };


