import type { StateStore } from "../state/store.js";

export interface SleepContract {
  id: string;
  service: string;
  pattern: string;
  grantedBy: string;
  expiresAt: string;
  maxMetricCeiling?: number;
  metricName?: string;
  metricUnit?: string;
}

export async function grantSleepContract(
  store: StateStore,
  contract: SleepContract,
): Promise<void> {
  const ttlMs = Math.max(1000, Date.parse(contract.expiresAt) - Date.now());
  await store.set(`sleep:${contract.service}:${contract.id}`, contract, ttlMs);
}

export interface ObservedMetric {
  name?: string;
  unit?: string;
  value: number;
}

export async function matchSleepContract(
  store: StateStore,
  service: string,
  alertText: string,
  currentMetricOrList?: number | ObservedMetric[],
  currentMetricUnit?: string,
  currentMetricName?: string,
): Promise<{ suppressed: boolean; contract?: SleepContract; reason?: string }> {
  const keys = await store.keys(`sleep:${service}:`);
  const now = Date.now();

  for (const key of keys) {
    const contract = await store.get<SleepContract>(key);
    if (!contract) continue;
    if (Date.parse(contract.expiresAt) <= now) continue;

    if (alertText.toLowerCase().includes(contract.pattern.toLowerCase())) {
      if (contract.maxMetricCeiling !== undefined) {
        let val: number | undefined;
        let unit: string | undefined;
        let name: string | undefined;

        if (Array.isArray(currentMetricOrList)) {
          if (!contract.metricName || !contract.metricUnit) {
            return {
              suppressed: false,
              contract,
              reason: "Sleep contract with maxMetricCeiling requires metricName and metricUnit",
            };
          }
          const matching = currentMetricOrList.filter(
            (m) =>
              m.name?.toLowerCase() === contract.metricName!.toLowerCase() &&
              m.unit?.toLowerCase() === contract.metricUnit!.toLowerCase(),
          );
          if (matching.length === 0) {
            return {
              suppressed: false,
              contract,
              reason: `No metric matching ${contract.metricName} (${contract.metricUnit}) found`,
            };
          }
          const maxVal = Math.max(...matching.map((m) => m.value));
          val = maxVal;
          unit = contract.metricUnit;
          name = contract.metricName;
        } else {
          val = currentMetricOrList;
          unit = currentMetricUnit;
          name = currentMetricName;
        }

        if (
          contract.metricUnit &&
          (!unit || contract.metricUnit.toLowerCase() !== unit.toLowerCase())
        ) {
          return {
            suppressed: false,
            contract,
            reason: `Metric unit mismatch or missing unit (expected ${contract.metricUnit}, got ${unit ?? "none"})`,
          };
        }
        if (
          contract.metricName &&
          (!name || contract.metricName.toLowerCase() !== name.toLowerCase())
        ) {
          return {
            suppressed: false,
            contract,
            reason: `Metric name mismatch or missing name (expected ${contract.metricName}, got ${name ?? "none"})`,
          };
        }
        if (val !== undefined && val > contract.maxMetricCeiling) {
          return {
            suppressed: false,
            contract,
            reason: `Metric ${val} exceeds sleep contract ceiling ${contract.maxMetricCeiling}`,
          };
        }
      }
      return { suppressed: true, contract };
    }
  }

  return { suppressed: false };
}
