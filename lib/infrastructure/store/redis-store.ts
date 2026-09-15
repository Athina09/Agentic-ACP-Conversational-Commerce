import type { KVStore } from "@/lib/infrastructure/store/kv-store";

type RedisClient = {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: string, opts?: { px?: number }) => Promise<unknown>;
  del: (...keys: string[]) => Promise<unknown>;
  exists: (...keys: string[]) => Promise<number>;
  keys: (pattern: string) => Promise<string[]>;
  mget: (...keys: string[]) => Promise<unknown[]>;
};

export class RedisKVStore<T> implements KVStore<T> {
  private client: RedisClient;

  constructor(url: string, token: string) {
    // Lazy require so local dev does not need the Redis package.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Redis } = require("@upstash/redis") as { Redis: new (opts: { url: string; token: string }) => RedisClient };
    this.client = new Redis({ url, token });
  }

  async get(key: string): Promise<T | undefined> {
    const value = await this.client.get(key);
    if (value == null) return undefined;
    if (typeof value === "string") {
      try {
        return JSON.parse(value) as T;
      } catch {
        return value as T;
      }
    }
    return value as T;
  }

  async set(key: string, value: T, ttlMs?: number): Promise<void> {
    const payload = JSON.stringify(value);
    if (ttlMs) await this.client.set(key, payload, { px: ttlMs });
    else await this.client.set(key, payload);
  }

  async delete(key: string): Promise<void> {
    await this.client.del(key);
  }

  async has(key: string): Promise<boolean> {
    return (await this.client.exists(key)) > 0;
  }

  /** Used by callers that enumerate everything in the shared store (orders inbox,
   * spend dashboard, saved bundles) and filter by shape client-side — mirrors
   * MemoryKVStore.values(). `KEYS *` scans the whole namespace: fine at this app's
   * scale (one shared demo store, no auth), not something to do on a large DB. */
  async values(): Promise<T[]> {
    const keys = await this.client.keys("*");
    if (keys.length === 0) return [];
    const raw = await this.client.mget(...keys);
    const out: T[] = [];
    for (const value of raw) {
      if (value == null) continue;
      if (typeof value === "string") {
        try {
          out.push(JSON.parse(value) as T);
        } catch {
          out.push(value as T);
        }
      } else {
        out.push(value as T);
      }
    }
    return out;
  }
}
