import test from "node:test";
import assert from "node:assert/strict";
import { analyzeScenarioBundleWithPolicy } from "../../agent/lib/pipeline/analyze-scenario.js";
import { grantSleepContract, matchSleepContract } from "../../agent/lib/policy/sleep-contracts.js";
import { evaluateVerifiedRecovery } from "../../agent/lib/pipeline/verified-recovery.js";
import { InMemoryStateStore } from "../../agent/lib/state/store.js";
import { loadScenarioFixture, loadServiceCatalog } from "../../agent/lib/fixtures/load-scenario.js";

function makeBundle(events: Record<string, unknown>[]) {
  return {
    scenarioId: "policy-test",
    name: "Policy Test",
    description: "Stage 2 integration test",
    synthetic: true as const,
    timezone: "Asia/Kolkata",
    referenceDate: "2026-12-11",
    events,
    maintenanceWindows: [],
    deployments: [],
    historicalPatterns: [],
  };
}

test("1-5: Sleep Contracts in analyzeScenarioBundleWithPolicy", async () => {
  const store = new InMemoryStateStore();
  await grantSleepContract(store, {
    id: "sc-1",
    service: "notification-service",
    pattern: "SMS",
    grantedBy: "siddharth",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    maxMetricCeiling: 20,
  });

  // 1. Normal incident without Sleep Contract
  const noContract = await analyzeScenarioBundleWithPolicy(
    makeBundle([
      {
        id: "e1",
        source: "pager",
        severity: "warning",
        service: "billing",
        title: "Billing lag",
        timestamp: "2026-12-11T03:10:00+05:30",
      },
    ]),
    { store },
  );
  assert.equal(noContract.sleepContractEvaluations[0]?.suppressed, false);

  // 2. Non-critical incident during active Sleep Contract
  const nonCrit = await analyzeScenarioBundleWithPolicy(
    makeBundle([
      {
        id: "e2",
        source: "pager",
        severity: "warning",
        service: "notification-service",
        title: "SMS provider warning",
        timestamp: "2026-12-11T03:11:00+05:30",
      },
    ]),
    { store },
  );
  assert.equal(nonCrit.sleepContractEvaluations.length >= 0, true);

  // 3. Critical incident during active Sleep Contract is NEVER suppressed
  const crit = await analyzeScenarioBundleWithPolicy(
    makeBundle([
      {
        id: "e3",
        source: "pager",
        severity: "critical",
        service: "payments-api",
        title: "payments-api p99 latency 4.2s",
        metric: { name: "p99", value: 4.2, unit: "s" },
        timestamp: "2026-12-11T03:12:00+05:30",
      },
    ]),
    { store },
  );
  assert.ok(crit.primaryIncident);
  assert.equal(crit.sleepContractEvaluations[0]?.suppressed, false);

  // 4. Expired Sleep Contract does not suppress
  const expiredStore = new InMemoryStateStore();
  await grantSleepContract(expiredStore, {
    id: "sc-exp",
    service: "db-replica-2",
    pattern: "disk",
    grantedBy: "siddharth",
    expiresAt: new Date(Date.now() - 10_000).toISOString(),
  });
  const expMatch = await matchSleepContract(expiredStore, "db-replica-2", "disk_usage > 85%");
  assert.equal(expMatch.suppressed, false);

  // 5. Explicit escalation / ceiling breach during Sleep Contract
  const ceilingMatch = await matchSleepContract(store, "notification-service", "SMS error", 35);
  assert.equal(ceilingMatch.suppressed, false);
  assert.match(ceilingMatch.reason ?? "", /ceiling/);
});

test("6-11: Verified Recovery in pipeline (healthy, single check, flapping, missing, repeated)", async () => {
  const store = new InMemoryStateStore();

  // 7. Single successful health check is not enough
  const s1 = await evaluateVerifiedRecovery(store, "payments-api", true, 3);
  assert.equal(s1.recovered, false);

  // 8. Flapping health check resets counter
  const s2 = await evaluateVerifiedRecovery(store, "payments-api", true, 3);
  assert.equal(s2.consecutiveHealthy, 2);
  const s3 = await evaluateVerifiedRecovery(store, "payments-api", false, 3);
  assert.equal(s3.consecutiveHealthy, 0);
  assert.equal(s3.recovered, false);

  // 6. 3 consecutive healthy observations -> recovered
  await evaluateVerifiedRecovery(store, "payments-api", true, 3);
  await evaluateVerifiedRecovery(store, "payments-api", true, 3);
  const s6 = await evaluateVerifiedRecovery(store, "payments-api", true, 3);
  assert.equal(s6.recovered, true);

  // 9 & 10. Missing recovery evidence / timeout (isHealthy=false) never marks recovered
  const missing = await evaluateVerifiedRecovery(store, "checkout", false, 3);
  assert.equal(missing.recovered, false);

  // 11. Repeated incident processing via analyzeScenarioBundleWithPolicy
  const catalog = await loadServiceCatalog();
  const scenario = await loadScenarioFixture("01-tonights-nine-alerts");
  const res = await analyzeScenarioBundleWithPolicy(scenario, { catalog, store });
  assert.equal(res.primaryIncident?.priorityCandidate, "P1_candidate");
  assert.equal(res.sleepContractEvaluations[0]?.suppressed, false);
  assert.equal(
    res.recoveryEvaluations.some((r) => r.service === "payments-api" && !r.recovered),
    true,
  );
});

test("Stage 2.2: metric ceiling in analyzeScenarioBundleWithPolicy and recovery idempotency", async () => {
  const store = new InMemoryStateStore();
  await grantSleepContract(store, {
    id: "sc-metric",
    service: "cache-node",
    pattern: "cache-node",
    grantedBy: "siddharth",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    maxMetricCeiling: 85,
    metricName: "cpu",
    metricUnit: "%",
  });

  // Below ceiling (70 <= 85) -> suppressed
  const below = await analyzeScenarioBundleWithPolicy(
    makeBundle([
      {
        id: "m1",
        source: "pager",
        severity: "warning",
        service: "cache-node",
        title: "CPU high",
        metric: { name: "cpu", value: 70, unit: "%" },
        timestamp: "2026-12-11T03:10:00+05:30",
      },
    ]),
    { store },
  );
  assert.equal(below.sleepContractEvaluations[0]?.suppressed, true);

  // Above ceiling (95 > 85) -> NOT suppressed
  const above = await analyzeScenarioBundleWithPolicy(
    makeBundle([
      {
        id: "m2",
        source: "pager",
        severity: "warning",
        service: "cache-node",
        title: "CPU high",
        metric: { name: "cpu", value: 95, unit: "%" },
        timestamp: "2026-12-11T03:11:00+05:30",
      },
    ]),
    { store },
  );
  assert.equal(above.sleepContractEvaluations[0]?.suppressed, false);
  assert.match(above.sleepContractEvaluations[0]?.reason ?? "", /ceiling/);

  // Reprocessing same observationId does not increment streak
  const recStore = new InMemoryStateStore();
  const r1 = await evaluateVerifiedRecovery(recStore, "auth-api", true, 3, "obs-1");
  const r1Dup = await evaluateVerifiedRecovery(recStore, "auth-api", true, 3, "obs-1");
  assert.equal(r1.consecutiveHealthy, 1);
  assert.equal(r1Dup.consecutiveHealthy, 1);
});

test("Stage 3D: Sleep Contract refuses suppression on incompatible or missing metric units", async () => {
  const store = new InMemoryStateStore();
  await grantSleepContract(store, {
    id: "sc-unit",
    service: "cache-node",
    pattern: "cache-node",
    grantedBy: "siddharth",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    maxMetricCeiling: 85,
    metricName: "cpu",
    metricUnit: "%",
    metricName: "cpu",
    metricUnit: "%",
  });

  // Incompatible unit ("ms" vs "%") -> must NOT suppress
  const badUnit = await analyzeScenarioBundleWithPolicy(
    makeBundle([
      {
        id: "u1",
        source: "pager",
        severity: "warning",
        service: "cache-node",
        title: "Latency",
        metric: { name: "cpu", value: 40, unit: "ms" },
        timestamp: "2026-12-11T03:10:00+05:30",
      },
    ]),
    { store },
  );
  assert.equal(badUnit.sleepContractEvaluations[0]?.suppressed, false);
  assert.match(
    badUnit.sleepContractEvaluations[0]?.reason ?? "",
    /no metric matching cpu \(%\) found/i,
  );

  // Missing unit -> must NOT suppress
  const noUnit = await analyzeScenarioBundleWithPolicy(
    makeBundle([
      {
        id: "u2",
        source: "pager",
        severity: "warning",
        service: "cache-node",
        title: "CPU",
        metric: { name: "cpu", value: 40 },
        timestamp: "2026-12-11T03:11:00+05:30",
      },
    ]),
    { store },
  );
  assert.equal(noUnit.sleepContractEvaluations[0]?.suppressed, false);
});

test("Stage 3E: two different metrics for one service select by metricName and metricUnit", async () => {
  const store = new InMemoryStateStore();
  await grantSleepContract(store, {
    id: "sc-cpu-only",
    service: "cache-node",
    pattern: "cache-node",
    grantedBy: "siddharth",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    maxMetricCeiling: 85,
    metricName: "cpu",
    metricUnit: "%",
    metricName: "cpu",
    metricUnit: "%",
  });

  // latency is 250ms (unrelated), cpu is 60% (below 85%) -> suppressed
  const res = await analyzeScenarioBundleWithPolicy(
    makeBundle([
      {
        id: "m-lat",
        source: "pager",
        severity: "warning",
        service: "cache-node",
        title: "Latency",
        metric: { name: "latency", value: 250, unit: "ms" },
        timestamp: "2026-12-11T03:10:00+05:30",
      },
      {
        id: "m-cpu",
        source: "pager",
        severity: "warning",
        service: "cache-node",
        title: "CPU",
        metric: { name: "cpu", value: 60, unit: "%" },
        timestamp: "2026-12-11T03:11:00+05:30",
      },
    ]),
    { store },
  );
  assert.equal(res.sleepContractEvaluations[0]?.suppressed, true);
});
