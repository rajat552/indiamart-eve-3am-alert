import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { getLiveness, getReadiness } from "./lib/channels/health.js";
import { pagerDutyAdapter, verifyPagerDutySignature } from "./lib/adapters/pagerduty.js";
import { alertmanagerAdapter } from "./lib/adapters/alertmanager.js";
import { datadogAdapter } from "./lib/adapters/datadog.js";
import { opsgenieAdapter } from "./lib/adapters/opsgenie.js";
import { createWebhookGuard } from "./lib/security/webhook-guard.js";
import { checkAndRecordDuplicate } from "./lib/state/persistent-dedup.js";
import { InMemoryStateStore, type StateStore } from "./lib/state/store.js";

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export function createAppServer(
  options: {
    store?: StateStore;
    webhookSecret?: string;
  } = {},
) {
  const store = options.store ?? new InMemoryStateStore();
  const guard = createWebhookGuard();

  return createServer(async (req, res) => {
    const url = req.url ?? "/";
    const method = req.method ?? "GET";

    if (method === "GET" && url === "/healthz") {
      const health = getLiveness();
      return sendJson(res, health.status, health.body);
    }

    if (method === "GET" && url === "/readyz") {
      const ready = await getReadiness({ stateStore: () => true });
      return sendJson(res, ready.status, ready.body);
    }

    if (method === "POST" && url.startsWith("/webhooks/")) {
      const provider = url.slice("/webhooks/".length);
      const rawBody = await readBody(req);
      const guardResult = guard.check({
        clientIp: req.socket.remoteAddress ?? "unknown",
        rawBody,
        timestampHeader: req.headers["x-webhook-timestamp"] as string | undefined,
      });

      if (!guardResult.allowed) {
        return sendJson(res, guardResult.status, { error: guardResult.reason });
      }

      if (provider === "pagerduty" && options.webhookSecret) {
        const sig = req.headers["x-pagerduty-signature"] as string | undefined;
        if (!verifyPagerDutySignature(rawBody, sig, options.webhookSecret)) {
          return sendJson(res, 401, { error: "Invalid PagerDuty signature" });
        }
      }

      let payload: unknown;
      try {
        payload = JSON.parse(rawBody);
      } catch {
        return sendJson(res, 400, { error: "Malformed JSON payload" });
      }

      const adapterMap = {
        pagerduty: pagerDutyAdapter,
        alertmanager: alertmanagerAdapter,
        datadog: datadogAdapter,
        opsgenie: opsgenieAdapter,
      } as const;

      const adapter = adapterMap[provider as keyof typeof adapterMap];
      if (!adapter) {
        return sendJson(res, 404, { error: `Unknown webhook provider: ${provider}` });
      }

      try {
        const events = adapter.parse(payload);
        const results = await Promise.all(
          events.map((e) => checkAndRecordDuplicate(store, e.fingerprint)),
        );
        return sendJson(res, 200, {
          accepted: events.length,
          duplicates: results.filter((r) => r.isDuplicate).length,
        });
      } catch {
        return sendJson(res, 400, { error: "Payload failed schema validation" });
      }
    }

    return sendJson(res, 404, { error: "Not found" });
  });
}
