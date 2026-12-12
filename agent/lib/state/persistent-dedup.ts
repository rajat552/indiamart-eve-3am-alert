import type { StateStore } from "./store.js";

export interface DeduplicationRecord {
  fingerprint: string;
  firstSeenAt: string;
  lastSeenAt: string;
  count: number;
}

export async function checkAndRecordDuplicate(
  store: StateStore,
  fingerprint: string,
  windowMs = 15 * 60 * 1000,
): Promise<{ isDuplicate: boolean; count: number }> {
  const key = `dedup:${fingerprint}`;
  const existing = await store.get<DeduplicationRecord>(key);
  const nowIso = new Date().toISOString();

  if (existing) {
    const updated: DeduplicationRecord = {
      ...existing,
      lastSeenAt: nowIso,
      count: existing.count + 1,
    };
    await store.set(key, updated, windowMs);
    return { isDuplicate: true, count: updated.count };
  }

  await store.set<DeduplicationRecord>(
    key,
    {
      fingerprint,
      firstSeenAt: nowIso,
      lastSeenAt: nowIso,
      count: 1,
    },
    windowMs,
  );
  return { isDuplicate: false, count: 1 };
}
