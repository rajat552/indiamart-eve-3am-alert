import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AlertSourceAdapter, NormalizedAlertEvent } from "./providers.js";

const PagerDutyV3Schema = z.object({
  event: z.object({
    id: z.string().min(1),
    event_type: z.string().min(1),
    occurred_at: z.string().min(1),
    data: z.object({
      id: z.string().min(1),
      title: z.string().min(1),
      urgency: z.enum(["high", "low"]).default("high"),
      status: z.string().optional(),
      incident_key: z.string().optional(),
      service: z.object({
        id: z.string().optional(),
        summary: z.string().default("unknown-service"),
      }),
    }),
  }),
});

export function verifyPagerDutySignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const expected = `v1=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
  const sigs = signatureHeader.split(",").map((s) => s.trim());
  return sigs.some((sig) => {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

export const pagerDutyAdapter: AlertSourceAdapter = {
  source: "pagerduty",
  parse(payload: unknown): NormalizedAlertEvent[] {
    const { event } = PagerDutyV3Schema.parse(payload);
    const isResolved = event.event_type === "incident.resolved" || event.data.status === "resolved";
    const severity = isResolved
      ? "resolved"
      : event.data.urgency === "high"
        ? "critical"
        : "warning";

    return [
      {
        id: event.id,
        fingerprint: event.data.incident_key ?? event.data.id,
        source: "pagerduty",
        service: event.data.service.summary,
        severity,
        title: event.data.title,
        summary: `[PagerDuty ${event.event_type}] ${event.data.title}`,
        timestamp: event.occurred_at,
        confidence: "high",
        metadata: {
          incidentId: event.data.id,
          urgency: event.data.urgency,
          serviceId: event.data.service.id,
        },
      },
    ];
  },
};
