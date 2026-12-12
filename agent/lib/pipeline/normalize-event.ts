import { createHash } from "node:crypto";
import {
  CanonicalEventSchema,
  EventSeveritySchema,
  EventSourceSchema,
  EventStatusSchema,
  EventTypeSchema,
  RawInputEventSchema,
  type CanonicalEvent,
  type EventSeverity,
  type EventSource,
  type EventStatus,
  type EventType,
  type EvidenceTrust,
  type ValidationIssue,
} from "../schemas/event.js";

const SERVICE_ALIASES: Record<string, string> = {
  "payment-api": "payments-api",
  "payments-api": "payments-api",
  payments: "payments-api",
  "checkout-api": "checkout-service",
  "checkout-service": "checkout-service",
  checkout: "checkout-service",
  "orders-api": "order-service",
  "order-service": "order-service",
  orders: "order-service",
  "notifications": "notification-service",
  "notification-service": "notification-service",
  "sms-service": "notification-service",
  "replica-db-2": "db-replica-2",
  "db-replica-2": "db-replica-2",
  "payment-gateway": "payment-gateway",
};

const AMBIGUOUS_SLASH_DATE = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/;
const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function canonicalizeServiceName(raw?: string): string | undefined {
  if (!raw) return undefined;
  const key = raw.trim().toLowerCase();
  if (!key) return undefined;
  return SERVICE_ALIASES[key] ?? key;
}

export function isValidIsoTimestampWithOffset(ts?: string): boolean {
  if (!ts) return false;
  if (AMBIGUOUS_SLASH_DATE.test(ts.trim())) return false;
  if (!ISO_WITH_OFFSET.test(ts.trim())) return false;
  return !Number.isNaN(Date.parse(ts));
}

export function formatIstTime(iso?: string): string {
  if (!iso || Number.isNaN(Date.parse(iso))) return "unknown-time";
  const d = new Date(iso);
  const formatter = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  return `${formatter.format(d)} IST`;
}

function normalizeSource(raw: string): EventSource {
  const lower = raw.trim().toLowerCase();
  const parsed = EventSourceSchema.safeParse(lower);
  if (parsed.success) return parsed.data;
  if (lower.includes("pager")) return "pager";
  if (lower.includes("slack")) return "slack";
  if (lower.includes("email") || lower.includes("mail")) return "email";
  if (lower.includes("support")) return "support";
  if (lower.includes("deploy")) return "deploy";
  if (lower.includes("metric")) return "metrics";
  return "manual";
}

function normalizeEventType(raw?: string, source?: EventSource): EventType {
  if (raw) {
    const parsed = EventTypeSchema.safeParse(raw.trim().toLowerCase());
    if (parsed.success) return parsed.data;
  }
  if (source === "deploy") return "deployment";
  if (source === "email") return "maintenance_notice";
  if (source === "support") return "customer_report";
  return "unknown";
}

function normalizeSeverity(raw?: string): EventSeverity {
  if (!raw) return "unknown";
  const lower = raw.trim().toLowerCase();
  const parsed = EventSeveritySchema.safeParse(lower);
  if (parsed.success) return parsed.data;
  if (lower === "crit" || lower === "sev1" || lower === "p1" || lower === "high") {
    return "critical";
  }
  if (lower === "warn" || lower === "medium") return "warning";
  if (lower === "ok" || lower === "low" || lower === "notice") return "info";
  return "unknown";
}

function normalizeStatus(raw?: string, eventType?: EventType): EventStatus {
  if (raw) {
    const lower = raw.trim().toLowerCase();
    const parsed = EventStatusSchema.safeParse(lower);
    if (parsed.success) return parsed.data;
    if (lower === "failed" || lower === "fail" || lower === "triggered") return "firing";
    if (lower === "ok" || lower === "resolved") return "recovered";
  }
  if (eventType === "maintenance_notice" || eventType === "deployment") return "informational";
  if (eventType === "customer_report") return "reported";
  return "unknown";
}

function inferTrust(
  explicit: EvidenceTrust | undefined,
  source: EventSource,
  eventType: EventType,
): EvidenceTrust {
  if (explicit) return explicit;
  if (eventType === "customer_report" || source === "support") return "human_reported";
  if (eventType === "maintenance_notice" || source === "email") return "external_notice";
  if (eventType === "metric_alert" || source === "metrics") return "measured";
  return "system_generated";
}

export function normalizeEventBatch(
  rawEvents: unknown[],
  defaultTimezone = "Asia/Kolkata",
  fallbackDiscoveredAt = "2026-12-11T03:18:00+05:30",
): { events: CanonicalEvent[]; issues: ValidationIssue[] } {
  const events: CanonicalEvent[] = [];
  const issues: ValidationIssue[] = [];

  for (let i = 0; i < rawEvents.length; i++) {
    const raw = rawEvents[i];
    const parsedRaw = RawInputEventSchema.safeParse(raw);
    if (!parsedRaw.success) {
      issues.push({
        index: i,
        code: "INVALID_EVENT_SHAPE",
        message: parsedRaw.error.issues.map((iss) => iss.message).join("; "),
        severity: "error",
      });
      continue;
    }

    const input = parsedRaw.data;
    const source = normalizeSource(input.source);
    const eventType = normalizeEventType(input.eventType, source);
    const severity = normalizeSeverity(input.severity);
    const status = normalizeStatus(input.status, eventType);
    const service = canonicalizeServiceName(input.service);

    let occurredAt: string | undefined;
    if (input.occurredAt) {
      if (isValidIsoTimestampWithOffset(input.occurredAt)) {
        occurredAt = input.occurredAt;
      } else {
        issues.push({
          index: i,
          eventId: input.id,
          field: "occurredAt",
          code: "AMBIGUOUS_OR_INVALID_TIMESTAMP",
          message: `Timestamp "${input.occurredAt}" is missing ISO-8601 offset or is ambiguous; retained as unknown.`,
          severity: "warning",
        });
      }
    } else {
      issues.push({
        index: i,
        eventId: input.id,
        field: "occurredAt",
        code: "MISSING_TIMESTAMP",
        message: "Event lacks occurredAt; ordering will rely on discoveredAt or remain partial.",
        severity: "warning",
      });
    }

    const discoveredAt = isValidIsoTimestampWithOffset(input.discoveredAt)
      ? input.discoveredAt!
      : fallbackDiscoveredAt;

    const title = input.title?.trim() || input.rawText?.slice(0, 120) || `${source} ${eventType}`;
    const id =
      input.id?.trim() ||
      `evt-${createHash("sha256")
        .update(JSON.stringify({ source, sourceEventId: input.sourceEventId, title, occurredAt }))
        .digest("hex")
        .slice(0, 12)}`;

    const canonical = CanonicalEventSchema.parse({
      id,
      source,
      sourceEventId: input.sourceEventId,
      eventType,
      occurredAt,
      discoveredAt,
      timezone: input.timezone || defaultTimezone,
      service,
      relatedServices: input.relatedServices?.map((s) => canonicalizeServiceName(s) ?? s),
      severity,
      originalSeverity: input.severity,
      title,
      description: input.description,
      metric: input.metric,
      status,
      actor: input.actor,
      evidenceTrust: inferTrust(input.evidenceTrust, source, eventType),
      rawText: input.rawText,
      links: input.links,
      labels: input.labels,
      metadata: input.metadata,
    });

    events.push(canonical);
  }

  return { events, issues };
}
