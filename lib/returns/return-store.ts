import { MemoryKVStore, type KVStore } from "@/lib/infrastructure/store/kv-store";
import type { ReturnRequest } from "@/lib/returns/types";

let returnStore: KVStore<ReturnRequest> | null = null;

export function getReturnStore(): KVStore<ReturnRequest> {
  if (!returnStore) {
    returnStore = new MemoryKVStore<ReturnRequest>();
  }
  return returnStore;
}

export function newReturnId(prefix = "ret"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
