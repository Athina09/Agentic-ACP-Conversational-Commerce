export interface KVStore<T> {
  get(key: string): Promise<T | undefined>;
  set(key: string, value: T, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<void>;
  has(key: string): Promise<boolean>;
  values?(): Promise<T[]>;
}

export class MemoryKVStore<T> implements KVStore<T> {
  private data = new Map<string, { value: T; expiresAt?: number }>();

  async get(key: string): Promise<T | undefined> {
    const entry = this.data.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt && Date.now() > entry.expiresAt) {
      this.data.delete(key);
      return undefined;
    }
    return entry.value;
  }

  async values(): Promise<T[]> {
    const now = Date.now();
    const result: T[] = [];
    for (const [key, entry] of Array.from(this.data.entries())) {
      if (entry.expiresAt && now > entry.expiresAt) {
        this.data.delete(key);
      } else {
        result.push(entry.value);
      }
    }
    return result;
  }

  async set(key: string, value: T, ttlMs?: number): Promise<void> {
    this.data.set(key, {
      value,
      expiresAt: ttlMs ? Date.now() + ttlMs : undefined,
    });
  }

  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }

  async has(key: string): Promise<boolean> {
    return (await this.get(key)) !== undefined;
  }
}
