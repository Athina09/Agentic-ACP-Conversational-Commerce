import type { KVStore } from "@/lib/infrastructure/store/kv-store";

type RedisClient = {
  get: (key: string) => Promise<unknown>;
  set: (key: string, value: string, opts?: { px?: number }) => Promise<unknown>;
  del: (...keys: string[]) => Promise<unknown>;
  exists: (...keys: string[]) => Promise<number>;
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
}
