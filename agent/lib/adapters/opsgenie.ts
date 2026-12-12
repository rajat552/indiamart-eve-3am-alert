import { z } from "zod";
import type { AlertSeverity, AlertSourceAdapter, NormalizedAlertEvent } from "./providers.js";

const OpsgenieWebhookSchema = z.object({
  action: z.string().default("Create"),
  alert: z.object({
    alertId: z.string().min(1),
    alias: z.string().optional(),
    message: z.string().min(1),
    description: z.string().optional(),
    priority: z.enum(["P1", "P2", "P3", "P4", "P5"]).default("P2"),
    createdAt: z.union([z.string(), z.number()]),
    tags: z.array(z.string()).default([]),
  }),
});

function mapSeverity(action: string, priority: string): AlertSeverity {
  if (action.toLowerCase() === "close" || action.toLowerCase() === "resolve") {
    return "resolved";
  }
  if (priority === "P1" || priority === "P2") return "critical";
  if (priority === "P3") return "warning";
  return "info";
}

export const opsgenieAdapter: AlertSourceAdapter = {
  source: "opsgenie",
  parse(payload: unknown): NormalizedAlertEvent[] {
    const { action, alert } = OpsgenieWebhookSchema.parse(payload);
    const svcTag = alert.tags.find((t) => t.startsWith("service:"));
    const timestamp =
      typeof alert.createdAt === "number"
        ? new Date(alert.createdAt).toISOString()
        : alert.createdAt;

    return [
      {
        id: alert.alertId,
        fingerprint: alert.alias ?? alert.alertId,
        source: "opsgenie",
        service: svcTag ? svcTag.slice("service:".length) : "unknown-service",
        severity: mapSeverity(action, alert.priority),
        title: alert.message,
        summary: alert.description ?? alert.message,
        timestamp,
        confidence: "high",
        metadata: {
          action,
          priority: alert.priority,
          tags: alert.tags,
        },
      },
    ];
  },
};
