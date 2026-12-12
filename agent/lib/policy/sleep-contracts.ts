import type { StateStore } from "../state/store.js";

export interface SleepContract {
  id: string;
  service: string;
  pattern: string;
  grantedBy: string;
  expiresAt: string;
  maxMetricCeiling?: number;
}

export async function grantSleepContract(
  store: StateStore,
  contract: SleepContract,
): Promise<void> {
  const ttlMs = Math.max(1000, Date.parse(contract.expiresAt) - Date.now());
  await store.set(`sleep:${contract.service}:${contract.id}`, contract, ttlMs);
}

export async function matchSleepContract(
  store: StateStore,
  service: string,
  alertText: string,
  currentMetricValue?: number,
): Promise<{ suppressed: boolean; contract?: SleepContract; reason?: string }> {
  const keys = await store.keys(`sleep:${service}:`);
  const now = Date.now();

  for (const key of keys) {
    const contract = await store.get<SleepContract>(key);
    if (!contract) continue;
    if (Date.parse(contract.expiresAt) <= now) continue;

    if (alertText.toLowerCase().includes(contract.pattern.toLowerCase())) {
      if (
        contract.maxMetricCeiling !== undefined &&
        currentMetricValue !== undefined &&
        currentMetricValue > contract.maxMetricCeiling
      ) {
        return {
          suppressed: false,
          contract,
          reason: `Metric ${currentMetricValue} exceeds sleep contract ceiling ${contract.maxMetricCeiling}`,
        };
      }
      return { suppressed: true, contract };
    }
  }

  return { suppressed: false };
}
