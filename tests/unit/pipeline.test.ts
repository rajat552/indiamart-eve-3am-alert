import assert from "node:assert/strict";
import test from "node:test";
import { loadScenarioFixture, loadServiceCatalog } from "../../agent/lib/fixtures/load-scenario.js";
import { analyzeScenarioBundle } from "../../agent/lib/pipeline/analyze-scenario.js";
import { classifySignals } from "../../agent/lib/pipeline/classify-noise.js";
import { normalizeEventBatch } from "../../agent/lib/pipeline/normalize-event.js";

test("Scenario 01: Tonight's nine alerts produces P1 payment/checkout incident with proper separation", async () => {
  const [bundle, catalog] = await Promise.all([
    loadScenarioFixture("01-tonights-nine-alerts"),
    loadServiceCatalog(),
  ]);
  const res = analyzeScenarioBundle(bundle, catalog);

  assert.equal(res.duplicateSummary.totalReceived, 9);
  assert.equal(res.duplicateSummary.uniqueEvents, 9);
  assert.ok(res.primaryIncident, "Expected primary incident");
  assert.equal(res.primaryIncident.priorityCandidate, "P1_candidate");
  assert.ok(res.primaryIncident.affectedServices.includes("payments-api"));
  assert.ok(res.primaryIncident.affectedServices.includes("checkout-service"));
  assert.equal(res.primaryIncident.customerImpact.hasMeasuredImpact, true);
  assert.equal(res.primaryIncident.customerImpact.hasReportedImpact, true);
  assert.equal(
    res.primaryIncident.customerImpact.reconciliationStatus,
    "unverified_pending_reconciliation",
  );

  // Secondary cluster keeps notification-service separate
  assert.equal(res.secondaryIncidents.length, 1);
  assert.ok(res.secondaryIncidents[0]!.affectedServices.includes("notification-service"));

  // Chronic disk warning kept visible with expiry & reopen rules
  assert.equal(res.knownNoise.length, 1);
  assert.equal(res.knownNoise[0]!.service, "db-replica-2");
  assert.equal(res.knownNoise[0]!.escalated, false);
  assert.ok(res.knownNoise[0]!.reopenConditions.length >= 3);

  // Transient 40s healthcheck flap preserved
  assert.equal(res.transientFlaps.length, 1);
  assert.equal(res.transientFlaps[0]!.durationSeconds, 40);
  assert.equal(res.transientFlaps[0]!.status, "recovered");

  // Hypotheses calibrated
  const gwHyp = res.primaryIncident.hypotheses.find((h) => h.id === "hyp-gateway-maintenance");
  assert.equal(gwHyp?.confidence, "moderate");
  const depHyp = res.primaryIncident.hypotheses.find((h) => h.id === "hyp-notification-deploy");
  assert.equal(depHyp?.confidence, "low");

  // Escalation & draft safety
  assert.equal(res.primaryIncident.escalation.shouldWakeDeployer, false);
  assert.equal(res.primaryIncident.escalation.ownershipStatus, "unknown");
  assert.equal(res.primaryIncident.supportDraft.label, "DRAFT — HUMAN REVIEW REQUIRED");
  assert.equal(res.primaryIncident.supportDraft.requiresHumanApproval, true);
});

test("Scenario 02: Payment outage without maintenance still detects P1 with low/unknown root cause", async () => {
  const [bundle, catalog] = await Promise.all([
    loadScenarioFixture("02-payment-outage-no-maintenance"),
    loadServiceCatalog(),
  ]);
  const res = analyzeScenarioBundle(bundle, catalog);
  assert.ok(res.primaryIncident);
  assert.equal(res.primaryIncident.priorityCandidate, "P1_candidate");
  const unknownHyp = res.primaryIncident.hypotheses.find(
    (h) => h.id === "hyp-unidentified-payment-cause",
  );
  assert.ok(unknownHyp);
  assert.equal(unknownHyp.confidence, "low");
});

test("Scenario 03: Maintenance with normal metrics does not create critical incident", async () => {
  const [bundle, catalog] = await Promise.all([
    loadScenarioFixture("03-maintenance-no-customer-impact"),
    loadServiceCatalog(),
  ]);
  const res = analyzeScenarioBundle(bundle, catalog);
  assert.equal(res.primaryIncident, null);
});

test("Scenario 04: Chronic disk warning only creates no active incident and retains knownNoise", async () => {
  const [bundle, catalog] = await Promise.all([
    loadScenarioFixture("04-chronic-disk-only"),
    loadServiceCatalog(),
  ]);
  const res = analyzeScenarioBundle(bundle, catalog);
  assert.equal(res.primaryIncident, null);
  assert.equal(res.knownNoise.length, 1);
  assert.equal(res.knownNoise[0]!.escalated, false);
});

test("Chronic disk anomaly outside window or above ceiling escalates to active", async () => {
  const bundle = await loadScenarioFixture("04-chronic-disk-only");
  bundle.events[0] = {
    ...bundle.events[0],
    occurredAt: "2026-12-11T14:00:00+05:30",
    metric: { name: "disk_usage_percent", value: 95, threshold: 85, unit: "%", comparator: "gt" },
  };
  const res = analyzeScenarioBundle(bundle);
  assert.equal(res.knownNoise[0]!.escalated, true);
  assert.ok(res.primaryIncident);
});

test("Scenario 05: Notification deploy + SMS error stays separate from payment path", async () => {
  const [bundle, catalog] = await Promise.all([
    loadScenarioFixture("05-notification-deploy-sms-only"),
    loadServiceCatalog(),
  ]);
  const res = analyzeScenarioBundle(bundle, catalog);
  assert.ok(res.primaryIncident);
  assert.equal(res.primaryIncident.priorityCandidate, "P3_candidate");
  assert.deepEqual(res.primaryIncident.affectedServices, ["notification-service"]);
});

test("Scenario 06: Support report with missing metrics triggers P2 investigation without fabricating metrics", async () => {
  const [bundle, catalog] = await Promise.all([
    loadScenarioFixture("06-support-report-with-missing-metrics"),
    loadServiceCatalog(),
  ]);
  const res = analyzeScenarioBundle(bundle, catalog);
  assert.ok(res.primaryIncident);
  assert.equal(res.primaryIncident.priorityCandidate, "P2_candidate");
  assert.equal(res.primaryIncident.customerImpact.hasMeasuredImpact, false);
  assert.equal(res.primaryIncident.customerImpact.hasReportedImpact, true);
});

test("Scenario 07: Conflicting signals preserves healthy payment metric as contradicting evidence", async () => {
  const [bundle, catalog] = await Promise.all([
    loadScenarioFixture("07-conflicting-signals"),
    loadServiceCatalog(),
  ]);
  const res = analyzeScenarioBundle(bundle, catalog);
  assert.ok(res.primaryIncident);
  const hyp = res.primaryIncident.hypotheses[0];
  assert.ok(hyp && hyp.contradictingEvidenceIds.length >= 1);
});

test("Scenario 08: Duplicate alerts collapse idempotently while FAILED/OK healthchecks remain distinct", async () => {
  const [bundle, catalog] = await Promise.all([
    loadScenarioFixture("08-duplicate-and-replayed-alerts"),
    loadServiceCatalog(),
  ]);
  const res = analyzeScenarioBundle(bundle, catalog);
  assert.equal(res.duplicateSummary.totalReceived, 4);
  assert.equal(res.duplicateSummary.duplicatesCollapsed, 1);
  assert.equal(res.duplicateSummary.uniqueEvents, 3);
  assert.equal(res.transientFlaps.length, 1);
  assert.equal(res.transientFlaps[0]!.durationSeconds, 40);
});

test("Ambiguous or missing timestamps produce validation warnings without fabricating times", () => {
  const { events, issues } = normalizeEventBatch([
    {
      source: "pager",
      eventType: "metric_alert",
      occurredAt: "03/04/26",
      service: "payment-api",
      severity: "CRIT",
      title: "Ambiguous date alert",
    },
  ]);
  assert.equal(events.length, 1);
  assert.equal(events[0]!.service, "payments-api");
  assert.equal(events[0]!.occurredAt, undefined);
  assert.ok(issues.some((i) => i.code === "AMBIGUOUS_OR_INVALID_TIMESTAMP"));
});

test("Repeated healthcheck flaps escalate instead of suppressing as transient", () => {
  const { events } = normalizeEventBatch([
    {
      id: "hc-1",
      source: "slack",
      eventType: "health_check",
      occurredAt: "2026-12-11T03:05:00+05:30",
      service: "order-service",
      status: "FAILED",
      title: "order-service healthcheck FAILED",
    },
    {
      id: "hc-2",
      source: "slack",
      eventType: "health_check",
      occurredAt: "2026-12-11T03:05:30+05:30",
      service: "order-service",
      status: "OK",
      title: "order-service healthcheck OK",
    },
    {
      id: "hc-3",
      source: "slack",
      eventType: "health_check",
      occurredAt: "2026-12-11T03:08:00+05:30",
      service: "order-service",
      status: "FAILED",
      title: "order-service healthcheck FAILED",
    },
  ]);
  const out = classifySignals(events, []);
  assert.equal(out.transientFlaps[0]!.status, "repeated_or_sustained");
  assert.equal(out.classifications.get("hc-3"), "active");
});
