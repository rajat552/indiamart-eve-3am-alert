import { InMemoryStateStore, type StateStore } from "./store.js";

export interface RedisClientLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, options?: { PX?: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
  keys(pattern: string): Promise<string[]>;
  quit(): Promise<unknown>;
}

export class RedisStateStore implements StateStore {
  constructor(private readonly client: RedisClientLike) {}

  async get<T = unknown>(key: string): Promise<T | null> {
    const raw = await this.client.get(key);
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set<T = unknown>(key: string, value: T, ttlMs?: number): Promise<void> {
    const serialized = JSON.stringify(value);
    if (ttlMs !== undefined) {
      await this.client.set(key, serialized, { PX: Math.max(1, ttlMs) });
    } else {
      await this.client.set(key, serialized);
    }
  }

  async delete(key: string): Promise<void> {
    await this.client.del(key);
  }

  async keys(prefix: string): Promise<string[]> {
    return this.client.keys(`${prefix}*`);
  }

  async close(): Promise<void> {
    await this.client.quit();
  }
}

export function createStateStore(redisClient?: RedisClientLike): StateStore {
  if (redisClient) {
    return new RedisStateStore(redisClient);
  }
  return new InMemoryStateStore();
}
