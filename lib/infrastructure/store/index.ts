import { MemoryKVStore, type KVStore } from "@/lib/infrastructure/store/kv-store";

export type { KVStore } from "@/lib/infrastructure/store/kv-store";

let sessionStore: KVStore<unknown> | null = null;
let catalogStore: KVStore<unknown> | null = null;

export function getSessionStore<T>(): KVStore<T> {
  if (!sessionStore) {
    const url = process.env.UPSTASH_REDIS_URL;
    const token = process.env.UPSTASH_REDIS_TOKEN;
    if (url && token) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { RedisKVStore } = require("./redis-store") as typeof import("./redis-store");
      sessionStore = new RedisKVStore(url, token);
    } else {
      sessionStore = new MemoryKVStore();
    }
  }
  return sessionStore as KVStore<T>;
}

export function getCatalogStore<T>(): KVStore<T> {
  if (!catalogStore) catalogStore = new MemoryKVStore();
  return catalogStore as KVStore<T>;
}
