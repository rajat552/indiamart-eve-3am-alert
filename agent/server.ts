import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pathToFileURL } from "node:url";
import { loadConfig } from "./lib/config.js";
import { getLiveness, getReadiness } from "./lib/channels/health.js";
import { analyzeScenarioBundleWithPolicy } from "./lib/pipeline/analyze-scenario.js";
import { pagerDutyAdapter, verifyPagerDutySignature } from "./lib/adapters/pagerduty.js";
import { alertmanagerAdapter } from "./lib/adapters/alertmanager.js";
import { datadogAdapter } from "./lib/adapters/datadog.js";
import { opsgenieAdapter } from "./lib/adapters/opsgenie.js";
import { createWebhookGuard } from "./lib/security/webhook-guard.js";
import { checkAndRecordDuplicate } from "./lib/state/persistent-dedup.js";
import { InMemoryStateStore, type StateStore } from "./lib/state/store.js";

class PayloadTooLargeError extends Error {}

function readBody(req: IncomingMessage, maxBytes = 256 * 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        settled = true;
        reject(new PayloadTooLargeError("Payload exceeds maximum size limit"));
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks).toString("utf8"));
      }
    });
    req.on("error", (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

function verifyBearerSecret(authHeader: string | undefined, secret: string): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) return false;
  const token = authHeader.slice("Bearer ".length).trim();
  const a = Buffer.from(token);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(body));
}

export function createAppServer(
  options: {
    store?: StateStore;
    webhookSecret?: string;
    allowUnauthenticatedDev?: boolean;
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
      let rawBody: string;
      try {
        rawBody = await readBody(req);
      } catch (err) {
        if (err instanceof PayloadTooLargeError) {
          return sendJson(res, 413, { error: err.message });
        }
        return sendJson(res, 400, { error: "Request stream error" });
      }
      const guardResult = guard.check({
        clientIp: req.socket.remoteAddress ?? "unknown",
        rawBody,
        timestampHeader: req.headers["x-webhook-timestamp"] as string | undefined,
      });

      if (!guardResult.allowed) {
        return sendJson(res, guardResult.status, { error: guardResult.reason });
      }

      if (!options.webhookSecret) {
        if (!options.allowUnauthenticatedDev) {
          return sendJson(res, 401, { error: "Webhook authentication is not configured" });
        }
      } else if (provider === "pagerduty") {
        const sig = req.headers["x-pagerduty-signature"] as string | undefined;
        if (!verifyPagerDutySignature(rawBody, sig, options.webhookSecret)) {
          return sendJson(res, 401, { error: "Invalid PagerDuty signature" });
        }
      } else if (!verifyBearerSecret(req.headers.authorization, options.webhookSecret)) {
        return sendJson(res, 401, { error: "Missing or invalid Bearer token" });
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
        const analysis = await analyzeScenarioBundleWithPolicy(
          {
            scenarioId: `webhook-${provider}`,
            name: `Webhook ${provider}`,
            description: `Live ${provider} webhook batch`,
            synthetic: true,
            timezone: "UTC",
            referenceDate: new Date().toISOString().slice(0, 10),
            events: events.map((e) => ({
              id: e.id,
              source: e.source,
              severity: e.severity,
              service: e.service,
              title: e.title,
              timestamp: e.timestamp,
            })),
            maintenanceWindows: [],
            deployments: [],
            historicalPatterns: [],
          },
          { store },
        );
        return sendJson(res, 200, {
          accepted: events.length,
          duplicates: results.filter((r) => r.isDuplicate).length,
          analysisId: analysis.analysisId,
          sleepContractEvaluations: analysis.sleepContractEvaluations,
          recoveryEvaluations: analysis.recoveryEvaluations,
        });
      } catch {
        return sendJson(res, 400, { error: "Payload failed schema validation" });
      }
    }

    return sendJson(res, 404, { error: "Not found" });
  });
}

const isMain =
  typeof process.argv[1] === "string" && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const cfg = loadConfig();
  const host = process.env.HOST ?? "0.0.0.0";
  const server = createAppServer({
    webhookSecret: cfg.WEBHOOK_SECRET,
    allowUnauthenticatedDev: cfg.AGENT_MODE === "fixture",
  });
  server.listen(cfg.PORT, host, () => {
    console.info(JSON.stringify({ event: "server.listening", host, port: cfg.PORT }));
  });
}
