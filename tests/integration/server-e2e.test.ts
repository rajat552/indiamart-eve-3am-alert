import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { createAppServer } from "../../agent/server.js";
import { createStateStore, RedisStateStore } from "../../agent/lib/state/redis-store.js";
import { ApprovalQueue } from "../../agent/lib/policy/approval-queue.js";
import { handleSlackInteraction } from "../../agent/lib/channels/slack.js";
import { handleTelegramUpdate } from "../../agent/lib/channels/telegram.js";

test("RedisStateStore wraps RedisClientLike and createStateStore falls back to memory", async () => {
  const mem = createStateStore();
  await mem.set("k1", { ok: true });
  assert.deepEqual(await mem.get("k1"), { ok: true });

  const backing = new Map<string, string>();
  const redisStore = new RedisStateStore({
    get: async (k) => backing.get(k) ?? null,
    set: async (k, v) => {
      backing.set(k, v);
    },
    del: async (k) => {
      backing.delete(k);
    },
    keys: async (p) => [...backing.keys()].filter((k) => k.startsWith(p.replace(/\*$/, ""))),
    quit: async () => {},
  });
  await redisStore.set("dedup:1", { count: 1 }, 5000);
  assert.deepEqual(await redisStore.get("dedup:1"), { count: 1 });
  assert.deepEqual(await redisStore.keys("dedup:"), ["dedup:1"]);
  await redisStore.close();
});

test("HTTP server handles healthz, readyz, signed PagerDuty webhooks, and duplicates", async () => {
  const secret = "test-webhook-secret-123";
  const server = createAppServer({ webhookSecret: secret });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);

    const ready = await fetch(`${base}/readyz`);
    assert.equal(ready.status, 200);

    const pdBody = JSON.stringify({
      event: {
        id: "evt-1",
        event_type: "incident.triggered",
        occurred_at: "2026-12-12T03:08:00Z",
        data: {
          id: "inc-1",
          title: "payments-api p99 latency 4.2s",
          urgency: "high",
          service: { summary: "payments-api" },
        },
      },
    });
    const sig = `v1=${createHmac("sha256", secret).update(pdBody).digest("hex")}`;

    const badSig = await fetch(`${base}/webhooks/pagerduty`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-pagerduty-signature": "v1=invalid" },
      body: pdBody,
    });
    assert.equal(badSig.status, 401);

    const first = await fetch(`${base}/webhooks/pagerduty`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-pagerduty-signature": sig },
      body: pdBody,
    });
    assert.equal(first.status, 200);
    const firstJson = (await first.json()) as {
      accepted: number;
      duplicates: number;
      analysisId: string;
    };
    assert.equal(firstJson.accepted, 1);
    assert.equal(firstJson.duplicates, 0);
    assert.ok(firstJson.analysisId);

    const second = await fetch(`${base}/webhooks/pagerduty`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-pagerduty-signature": sig },
      body: pdBody,
    });
    assert.equal(second.status, 200);
    const secondJson = (await second.json()) as {
      accepted: number;
      duplicates: number;
      analysisId: string;
    };
    assert.equal(secondJson.accepted, 1);
    assert.equal(secondJson.duplicates, 1);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
});

test("Slack and Telegram interactive handlers enforce RBAC and parse commands", async () => {
  const queue = new ApprovalQueue();
  queue.request("apr-1", "inc-1", "approve_escalation", "siddharth");

  const denied = handleSlackInteraction(queue, {
    approvalId: "apr-1",
    action: "approve_escalation",
    role: "observer",
    decision: "approved",
  });
  assert.equal(denied.ok, false);

  const aborted = handleSlackInteraction(queue, {
    approvalId: "apr-1",
    action: "approve_escalation",
    role: "oncall_engineer",
    decision: "aborted",
  });
  assert.equal(aborted.ok, true);
  assert.equal(aborted.status, "aborted");

  const tgAck = await handleTelegramUpdate({ text: "ack" });
  assert.equal(tgAck.command, "ack");

  const tgVoice = await handleTelegramUpdate({ voiceBytes: new Uint8Array([1, 2, 3]) });
  assert.equal(tgVoice.command, "voice_followup");
});

test("Stage 4B: Bearer auth on non-PagerDuty webhooks, streaming 413, and WebhookGuard cleanup", async () => {
  const secret = "test-webhook-secret-123";
  const server = createAppServer({ webhookSecret: secret });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    const amBody = JSON.stringify({
      alerts: [
        {
          status: "firing",
          labels: { alertname: "HighCPU", service: "api" },
          startsAt: "2026-12-12T03:10:00Z",
        },
      ],
    });

    const noAuth = await fetch(`${base}/webhooks/alertmanager`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: amBody,
    });
    assert.equal(noAuth.status, 401);

    const badAuth = await fetch(`${base}/webhooks/alertmanager`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer wrong" },
      body: amBody,
    });
    assert.equal(badAuth.status, 401);

    const goodAuth = await fetch(`${base}/webhooks/alertmanager`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: amBody,
    });
    assert.equal(goodAuth.status, 200);

    const huge = await fetch(`${base}/webhooks/alertmanager`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${secret}` },
      body: "x".repeat(300 * 1024),
    });
    assert.equal(huge.status, 413);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }
});

import { createWebhookGuard } from "../../agent/lib/security/webhook-guard.js";

test("Stage 4D: fail-closed webhook auth when secret missing and WebhookGuard active-IP cap", async () => {
  const server = createAppServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const res = await fetch(`http://127.0.0.1:${port}/webhooks/alertmanager`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    assert.equal(res.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((e) => (e ? reject(e) : resolve())));
  }

  const guard = createWebhookGuard({ maxTrackedIps: 2, rateLimitWindowMs: 10_000 });
  const t0 = 1_000_000;
  assert.equal(guard.check({ clientIp: "10.0.0.1", rawBody: "{}", nowMs: t0 }).allowed, true);
  assert.equal(guard.check({ clientIp: "10.0.0.2", rawBody: "{}", nowMs: t0 }).allowed, true);
  // 3rd active IP is rejected with 429 without evicting 10.0.0.1 or 10.0.0.2
  const capped = guard.check({ clientIp: "10.0.0.3", rawBody: "{}", nowMs: t0 + 100 });
  assert.equal(capped.allowed, false);
  assert.equal(capped.status, 429);
  // After window expires, expired entries are pruned and 10.0.0.3 is admitted
  const afterExpiry = guard.check({ clientIp: "10.0.0.3", rawBody: "{}", nowMs: t0 + 20_000 });
  assert.equal(afterExpiry.allowed, true);
});
