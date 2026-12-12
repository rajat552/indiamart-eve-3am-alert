import { z } from "zod";

export const EventSourceSchema = z.enum([
  "pager",
  "slack",
  "email",
  "support",
  "deploy",
  "metrics",
  "manual",
]);
export type EventSource = z.infer<typeof EventSourceSchema>;

export const EventTypeSchema = z.enum([
  "metric_alert",
  "health_check",
  "maintenance_notice",
  "deployment",
  "customer_report",
  "log_signal",
  "unknown",
]);
export type EventType = z.infer<typeof EventTypeSchema>;

export const EventSeveritySchema = z.enum([
  "critical",
  "warning",
  "info",
  "unknown",
]);
export type EventSeverity = z.infer<typeof EventSeveritySchema>;

export const EventStatusSchema = z.enum([
  "firing",
  "recovered",
  "informational",
  "reported",
  "unknown",
]);
export type EventStatus = z.infer<typeof EventStatusSchema>;

export const EvidenceTrustSchema = z.enum([
  "measured",
  "system_generated",
  "human_reported",
  "external_notice",
  "inferred",
]);
export type EvidenceTrust = z.infer<typeof EvidenceTrustSchema>;

export const MetricSnapshotSchema = z.object({
  name: z.string().min(1),
  value: z.number(),
  threshold: z.number().optional(),
  baseline: z.number().optional(),
  unit: z.string().optional(),
  comparator: z.enum(["gt", "gte", "lt", "lte", "eq"]).optional(),
});
export type MetricSnapshot = z.infer<typeof MetricSnapshotSchema>;

export const ActorSchema = z.object({
  id: z.string().optional(),
  displayName: z.string().optional(),
  role: z.string().optional(),
});
export type Actor = z.infer<typeof ActorSchema>;

export const LinkSchema = z.object({
  label: z.string().min(1),
  url: z.string().min(1),
});

export const CanonicalEventSchema = z.object({
  id: z.string().min(1),
  source: EventSourceSchema,
  sourceEventId: z.string().optional(),
  eventType: EventTypeSchema,
  occurredAt: z.string().optional(),
  discoveredAt: z.string().min(1),
  timezone: z.string().min(1).default("Asia/Kolkata"),
  service: z.string().optional(),
  relatedServices: z.array(z.string()).optional(),
  severity: EventSeveritySchema.default("unknown"),
  originalSeverity: z.string().optional(),
  title: z.string().min(1),
  description: z.string().optional(),
  metric: MetricSnapshotSchema.optional(),
  status: EventStatusSchema.default("unknown"),
  actor: ActorSchema.optional(),
  evidenceTrust: EvidenceTrustSchema,
  rawText: z.string().optional(),
  links: z.array(LinkSchema).optional(),
  labels: z.record(z.string(), z.string()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  fingerprint: z.string().optional(),
  duplicateOf: z.string().optional(),
  duplicateCount: z.number().int().nonnegative().optional(),
});
export type CanonicalEvent = z.infer<typeof CanonicalEventSchema>;

export const RawInputEventSchema = z.object({
  id: z.string().optional(),
  source: z.string().min(1),
  sourceEventId: z.string().optional(),
  eventType: z.string().optional(),
  occurredAt: z.string().optional(),
  discoveredAt: z.string().optional(),
  timezone: z.string().optional(),
  service: z.string().optional(),
  relatedServices: z.array(z.string()).optional(),
  severity: z.string().optional(),
  title: z.string().optional(),
  description: z.string().optional(),
  metric: z
    .object({
      name: z.string(),
      value: z.number(),
      threshold: z.number().optional(),
      baseline: z.number().optional(),
      unit: z.string().optional(),
      comparator: z.enum(["gt", "gte", "lt", "lte", "eq"]).optional(),
    })
    .optional(),
  status: z.string().optional(),
  actor: ActorSchema.optional(),
  evidenceTrust: EvidenceTrustSchema.optional(),
  rawText: z.string().optional(),
  links: z.array(LinkSchema).optional(),
  labels: z.record(z.string(), z.string()).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type RawInputEvent = z.infer<typeof RawInputEventSchema>;

export const ValidationIssueSchema = z.object({
  index: z.number().int().nonnegative(),
  eventId: z.string().optional(),
  field: z.string().optional(),
  code: z.string(),
  message: z.string(),
  severity: z.enum(["error", "warning"]),
});
export type ValidationIssue = z.infer<typeof ValidationIssueSchema>;
