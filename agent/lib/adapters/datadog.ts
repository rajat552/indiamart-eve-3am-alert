import { z } from "zod";
import type { AlertSeverity, AlertSourceAdapter, NormalizedAlertEvent } from "./providers.js";

const DatadogWebhookSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  body: z.string().default(""),
  alert_type: z.enum(["error", "warning", "info", "success"]).default("error"),
  date: z.union([z.string(), z.number()]),
  tags: z.array(z.string()).default([]),
  link: z.string().optional(),
});

function mapSeverity(alertType: string): AlertSeverity {
  if (alertType === "success") return "resolved";
  if (alertType === "error") return "critical";
  if (alertType === "warning") return "warning";
  return "info";
}

function extractService(tags: string[]): string {
  const svcTag = tags.find((t) => t.startsWith("service:"));
  return svcTag ? svcTag.slice("service:".length) : "unknown-service";
}

export const datadogAdapter: AlertSourceAdapter = {
  source: "datadog",
  parse(payload: unknown): NormalizedAlertEvent[] {
    const parsed = DatadogWebhookSchema.parse(payload);
    const timestamp =
      typeof parsed.date === "number" ? new Date(parsed.date * 1000).toISOString() : parsed.date;

    return [
      {
        id: parsed.id,
        fingerprint: `datadog:${parsed.id}`,
        source: "datadog",
        service: extractService(parsed.tags),
        severity: mapSeverity(parsed.alert_type),
        title: parsed.title,
        summary: parsed.body || parsed.title,
        timestamp,
        confidence: "high",
        metadata: {
          tags: parsed.tags,
          link: parsed.link,
        },
      },
    ];
  },
};
