import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { pagerDutyAdapter, verifyPagerDutySignature } from "../../agent/lib/adapters/pagerduty.js";
import { alertmanagerAdapter } from "../../agent/lib/adapters/alertmanager.js";
import { datadogAdapter } from "../../agent/lib/adapters/datadog.js";
import { opsgenieAdapter } from "../../agent/lib/adapters/opsgenie.js";
import { createWebhookGuard } from "../../agent/lib/security/webhook-guard.js";
import { createGitHubDeployAdapter } from "../../agent/lib/adapters/deploy-history.js";
import { createPrometheusTelemetryAdapter } from "../../agent/lib/adapters/telemetry.js";
import { fetchStatuspageSummary } from "../../agent/lib/adapters/statuspage.js";
import { resolveServiceOwner } from "../../agent/lib/catalog.js";

test("PagerDuty v3 adapter normalizes payload and verifies HMAC signature", () => {
  const payload = {
    event: {
      id: "pd-evt-1",
      event_type: "incident.triggered",
      occurred_at: "2026-12-12T03:08:00Z",
      data: {
        id: "inc-1",
        title: "payments-api p99 latency 4.2s",
        urgency: "high",
        service: { id: "svc-1", summary: "payments-api" },
      },
    },
  };
  const raw = JSON.stringify(payload);
  const sig = `v1=${createHmac("sha256", "test-secret").update(raw).digest("hex")}`;

  assert.equal(verifyPagerDutySignature(raw, sig, "test-secret"), true);
  assert.equal(verifyPagerDutySignature(raw, "v1=bad", "test-secret"), false);

  const events = pagerDutyAdapter.parse(payload);
  assert.equal(events.length, 1);
  assert.equal(events[0].service, "payments-api");
  assert.equal(events[0].severity, "critical");
});

test("Alertmanager, Datadog, and Opsgenie adapters normalize firing and resolved events", () => {
  const am = alertmanagerAdapter.parse({
    alerts: [
      {
        status: "firing",
        labels: { alertname: "HighLatency", service: "checkout", severity: "critical" },
        annotations: { summary: "Checkout latency high" },
        startsAt: "2026-12-12T03:12:00Z",
        fingerprint: "fp-1",
      },
    ],
  });
  assert.equal(am[0].severity, "critical");
  assert.equal(am[0].fingerprint, "fp-1");

  const dd = datadogAdapter.parse({
    id: "dd-1",
    title: "Disk > 85%",
    alert_type: "warning",
    date: 1700000000,
    tags: ["service:db-replica-2"],
  });
  assert.equal(dd[0].service, "db-replica-2");
  assert.equal(dd[0].severity, "warning");

  const og = opsgenieAdapter.parse({
    action: "Close",
    alert: {
      alertId: "og-1",
      message: "Order healthcheck",
      priority: "P2",
      createdAt: "2026-12-12T03:09:00Z",
      tags: ["service:order-service"],
    },
  });
  assert.equal(og[0].severity, "resolved");
});

test("WebhookGuard enforces replay window and rate limit", () => {
  const guard = createWebhookGuard({ rateLimitMax: 2, replayWindowMs: 60_000 });
  const now = Date.parse("2026-12-12T03:10:00Z");

  assert.equal(
    guard.check({
      clientIp: "1.2.3.4",
      rawBody: "{}",
      timestampHeader: "2026-12-12T03:09:30Z",
      nowMs: now,
    }).allowed,
    true,
  );
  assert.equal(
    guard.check({
      clientIp: "1.2.3.4",
      rawBody: "{}",
      timestampHeader: "2026-12-12T03:00:00Z",
      nowMs: now,
    }).status,
    401,
  );
  assert.equal(guard.check({ clientIp: "1.2.3.4", rawBody: "{}", nowMs: now }).allowed, true);
  assert.equal(guard.check({ clientIp: "1.2.3.4", rawBody: "{}", nowMs: now }).status, 429);
});

test("Deploy, telemetry, statuspage, and catalog adapters degrade gracefully offline", async () => {
  const failingFetch = (async () => {
    throw new Error("network down");
  }) as unknown as typeof fetch;

  const deploys = await createGitHubDeployAdapter({
    owner: "org",
    repo: "app",
    fetchImpl: failingFetch,
  }).fetchRecentDeploys("payments-api", 60);
  assert.deepEqual(deploys, []);

  const telemetry = await createPrometheusTelemetryAdapter({
    baseUrl: "http://localhost:9090",
    fetchImpl: failingFetch,
  }).fetchSnapshot("payments-api");
  assert.equal(telemetry.status, "unavailable");

  const status = await fetchStatuspageSummary(
    "Razorpay",
    "https://status.example.com",
    failingFetch,
  );
  assert.equal(status.indicator, "unavailable");

  const unknownOwner = resolveServiceOwner({}, "payments-api");
  assert.equal(unknownOwner.known, false);
  assert.match(unknownOwner.owner, /unknown/);
});
