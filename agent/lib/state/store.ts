export interface StateStore {
  get<T = unknown>(key: string): Promise<T | null>;
  set<T = unknown>(key: string, value: T, ttlMs?: number): Promise<void>;
  delete(key: string): Promise<void>;
  keys(prefix: string): Promise<string[]>;
  close(): Promise<void>;
}

interface MemoryEntry {
  value: unknown;
  expiresAt?: number;
}

export class InMemoryStateStore implements StateStore {
  private readonly store = new Map<string, MemoryEntry>();

  async get<T = unknown>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== undefined && Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  async set<T = unknown>(key: string, value: T, ttlMs?: number): Promise<void> {
    this.store.set(key, {
      value,
      expiresAt: ttlMs !== undefined ? Date.now() + ttlMs : undefined,
    });
  }

  async delete(key: string): Promise<void> {
    this.store.delete(key);
  }

  async keys(prefix: string): Promise<string[]> {
    const now = Date.now();
    const matched: string[] = [];
    for (const [k, entry] of this.store.entries()) {
      if (entry.expiresAt !== undefined && now > entry.expiresAt) {
        this.store.delete(k);
        continue;
      }
      if (k.startsWith(prefix)) matched.push(k);
    }
    return matched;
  }

  async close(): Promise<void> {
    this.store.clear();
  }
}
