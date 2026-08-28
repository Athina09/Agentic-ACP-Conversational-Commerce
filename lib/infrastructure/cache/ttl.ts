type CacheEntry<T> = { value: T; expires: number };

type GlobalTtl = typeof globalThis & {
  __ttlCache?: Map<string, CacheEntry<unknown>>;
};

/**
 * How long a stale entry is still served (while a refresh runs in the
 * background) before it is treated as a real miss.
 */
const STALE_GRACE_MS = 30 * 60_000;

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

/**
 * Stale-while-revalidate read: returns the value even after it expires (up to
 * STALE_GRACE_MS later) with `fresh: false` so the caller can serve it now and
 * refresh in the background.
 */
export function ttlEntry<T>(key: string): { value: T; fresh: boolean } | undefined {
  const entry = bucket().get(key) as CacheEntry<T> | undefined;
  if (!entry) return undefined;
  const now = Date.now();
  if (entry.expires + STALE_GRACE_MS <= now) {
    bucket().delete(key);
    return undefined;
  }
  return { value: entry.value, fresh: entry.expires > now };
}

export function ttlSet<T>(key: string, value: T, ttlMs: number) {
  bucket().set(key, { value, expires: Date.now() + ttlMs });
}
