import type { StateStore } from "../state/store.js";

export interface RecoveryState {
  service: string;
  consecutiveHealthy: number;
  recovered: boolean;
  lastCheckedAt: string;
  lastObservationId?: string;
}

export async function evaluateVerifiedRecovery(
  store: StateStore,
  service: string,
  isHealthy: boolean,
  requiredConsecutiveHealthy = 3,
  observationId?: string,
): Promise<RecoveryState> {
  const key = `recovery:${service}`;
  const prev = await store.get<RecoveryState>(key);

  if (observationId && prev?.lastObservationId === observationId) {
    return prev;
  }

  const consecutiveHealthy = isHealthy ? (prev?.consecutiveHealthy ?? 0) + 1 : 0;
  const recovered = consecutiveHealthy >= requiredConsecutiveHealthy;

  const next: RecoveryState = {
    service,
    consecutiveHealthy,
    recovered,
    lastCheckedAt: new Date().toISOString(),
    ...(observationId ? { lastObservationId: observationId } : {}),
  };

  await store.set(key, next, 60 * 60 * 1000);
  return next;
}
