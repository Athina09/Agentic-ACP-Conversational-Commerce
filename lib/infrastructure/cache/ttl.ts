type CacheEntry<T> = { value: T; expires: number };

type GlobalTtl = typeof globalThis & {
  __ttlCache?: Map<string, CacheEntry<unknown>>;
};

function bucket() {
  const g = globalThis as GlobalTtl;
  if (!g.__ttlCache) g.__ttlCache = new Map();
  return g.__ttlCache;
}

export function ttlGet<T>(key: string): T | undefined {
  const entry = bucket().get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  if (entry.expires <= Date.now()) {
    bucket().delete(key);
    return undefined;
  }
  return entry.value;
}

export function ttlSet<T>(key: string, value: T, ttlMs: number) {
  bucket().set(key, { value, expires: Date.now() + ttlMs });
}
