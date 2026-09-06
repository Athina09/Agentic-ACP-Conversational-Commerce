import { MemoryKVStore, type KVStore } from "@/lib/infrastructure/store/kv-store";

export type { KVStore } from "@/lib/infrastructure/store/kv-store";

/**
 * Pin the store singletons to `globalThis`. In Next.js dev each route handler is
 * bundled separately and modules are re-evaluated on HMR, so a plain module-level
 * `let` would give `/start` and `/answer` *different* in-memory stores — a
 * session written by one route would look "expired" to the next. A global cache
 * keeps one instance per server process.
 */
type StoreGlobal = typeof globalThis & {
  __acpSessionStore?: KVStore<unknown>;
  __acpCatalogStore?: KVStore<unknown>;
};

const g = globalThis as StoreGlobal;

export function getSessionStore<T>(): KVStore<T> {
  if (!g.__acpSessionStore) {
    const url = process.env.UPSTASH_REDIS_URL;
    const token = process.env.UPSTASH_REDIS_TOKEN;
    if (url && token) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { RedisKVStore } = require("./redis-store") as typeof import("./redis-store");
      g.__acpSessionStore = new RedisKVStore(url, token);
    } else {
      g.__acpSessionStore = new MemoryKVStore();
    }
  }
  return g.__acpSessionStore as KVStore<T>;
}

export function getCatalogStore<T>(): KVStore<T> {
  if (!g.__acpCatalogStore) g.__acpCatalogStore = new MemoryKVStore();
  return g.__acpCatalogStore as KVStore<T>;
}
