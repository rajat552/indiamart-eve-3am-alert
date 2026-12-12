import test from "node:test";
import assert from "node:assert/strict";
import { InMemoryStateStore } from "../../agent/lib/state/store.js";
import { checkAndRecordDuplicate } from "../../agent/lib/state/persistent-dedup.js";
import { evaluateVerifiedRecovery } from "../../agent/lib/pipeline/verified-recovery.js";
import { grantSleepContract, matchSleepContract } from "../../agent/lib/policy/sleep-contracts.js";
import { appendTimelineEntry, exportTimelineMarkdown } from "../../agent/lib/state/timelines.js";
import { CircuitBreaker } from "../../agent/lib/resilience/circuit-breaker.js";
import { recordAuditEvent, getAuditEvents } from "../../agent/lib/state/audit-store.js";
import { createShutdownManager } from "../../agent/lib/runtime/shutdown.js";

test("Persistent deduplication collapses repeated fingerprints", async () => {
  const store = new InMemoryStateStore();
  const first = await checkAndRecordDuplicate(store, "fp-disk-1");
  const second = await checkAndRecordDuplicate(store, "fp-disk-1");
  assert.equal(first.isDuplicate, false);
  assert.equal(second.isDuplicate, true);
  assert.equal(second.count, 2);
});

test("Verified recovery loop requires 3 consecutive healthy checks", async () => {
  const store = new InMemoryStateStore();
  const r1 = await evaluateVerifiedRecovery(store, "order-service", true, 3);
  const r2 = await evaluateVerifiedRecovery(store, "order-service", true, 3);
  const r3 = await evaluateVerifiedRecovery(store, "order-service", false, 3);
  const r4 = await evaluateVerifiedRecovery(store, "order-service", true, 3);
  assert.equal(r1.recovered, false);
  assert.equal(r2.recovered, false);
  assert.equal(r3.consecutiveHealthy, 0);
  assert.equal(r4.consecutiveHealthy, 1);
});

test("Sleep contracts suppress chronic noise but escalate above safety ceiling", async () => {
  const store = new InMemoryStateStore();
  await grantSleepContract(store, {
    id: "sc-1",
    service: "db-replica-2",
    pattern: "disk_usage > 85%",
    grantedBy: "siddharth",
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    maxMetricCeiling: 92,
  });

  const suppressed = await matchSleepContract(store, "db-replica-2", "disk_usage > 85%", 87);
  assert.equal(suppressed.suppressed, true);

  const escalated = await matchSleepContract(store, "db-replica-2", "disk_usage > 85%", 95);
  assert.equal(escalated.suppressed, false);
  assert.match(escalated.reason ?? "", /ceiling/);
});

test("CircuitBreaker opens after threshold failures and rejects fast", async () => {
  const cb = new CircuitBreaker({ failureThreshold: 2, resetTimeoutMs: 10_000 });
  await assert.rejects(() =>
    cb.execute(async () => {
      throw new Error("boom");
    }),
  );
  await assert.rejects(() =>
    cb.execute(async () => {
      throw new Error("boom");
    }),
  );
  assert.equal(cb.isOpen(), true);
  await assert.rejects(() => cb.execute(async () => "ok"), /CircuitBreaker is open/);
});

test("Timeline, audit trail, and graceful shutdown work end-to-end", async () => {
  const store = new InMemoryStateStore();
  const timeline = await appendTimelineEntry(store, "inc-307", "Payment Outage", "P1", {
    timestamp: "2026-12-12T03:08:00Z",
    actor: "agent",
    event: "Correlated 9 alerts into 1 incident",
  });
  assert.match(exportTimelineMarkdown(timeline), /Payment Outage/);

  await recordAuditEvent(store, {
    timestamp: "2026-12-12T03:09:00Z",
    incidentId: "inc-307",
    toolName: "rollback_deploy",
    decision: "deny",
    args: { token: "secret-123" },
  });
  const audits = await getAuditEvents(store, "inc-307");
  assert.equal(audits[0].args?.token, "[REDACTED]");

  const mgr = createShutdownManager();
  let closed = false;
  mgr.onShutdown(async () => {
    await store.close();
    closed = true;
  });
  await mgr.shutdown();
  assert.equal(mgr.isShuttingDown(), true);
  assert.equal(closed, true);
});
