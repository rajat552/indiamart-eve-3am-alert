import { z } from "zod";
import type { AlertSeverity, AlertSourceAdapter, NormalizedAlertEvent } from "./providers.js";

const AlertmanagerAlertSchema = z.object({
  status: z.enum(["firing", "resolved"]),
  labels: z.record(z.string(), z.string()).default({}),
  annotations: z.record(z.string(), z.string()).default({}),
  startsAt: z.string().min(1),
  endsAt: z.string().optional(),
  fingerprint: z.string().optional(),
});

const AlertmanagerPayloadSchema = z.object({
  receiver: z.string().optional(),
  status: z.enum(["firing", "resolved"]).optional(),
  alerts: z.array(AlertmanagerAlertSchema).min(1),
  commonLabels: z.record(z.string(), z.string()).default({}),
  commonAnnotations: z.record(z.string(), z.string()).default({}),
});

function mapSeverity(status: "firing" | "resolved", raw?: string): AlertSeverity {
  if (status === "resolved") return "resolved";
  const s = (raw ?? "").toLowerCase();
  if (s === "critical" || s === "page" || s === "p1") return "critical";
  if (s === "warning" || s === "warn") return "warning";
  return "info";
}

export const alertmanagerAdapter: AlertSourceAdapter = {
  source: "alertmanager",
  parse(payload: unknown): NormalizedAlertEvent[] {
    const parsed = AlertmanagerPayloadSchema.parse(payload);
    return parsed.alerts.map((alert, idx) => {
      const labels = { ...parsed.commonLabels, ...alert.labels };
      const annotations = { ...parsed.commonAnnotations, ...alert.annotations };
      const alertName = labels.alertname ?? "UnnamedAlert";
      const service = labels.service ?? labels.job ?? "unknown-service";
      const fingerprint = alert.fingerprint ?? `${alertName}:${service}:${labels.instance ?? idx}`;

      return {
        id: `${fingerprint}:${alert.startsAt}`,
        fingerprint,
        source: "alertmanager",
        service,
        severity: mapSeverity(alert.status, labels.severity),
        title: annotations.summary ?? alertName,
        summary: annotations.description ?? annotations.summary ?? alertName,
        timestamp: alert.startsAt,
        confidence: "high",
        metadata: {
          status: alert.status,
          labels,
          receiver: parsed.receiver,
        },
      };
    });
  },
};
