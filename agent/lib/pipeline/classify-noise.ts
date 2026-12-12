import type { HistoricalPattern } from "../schemas/context.js";
import type { CanonicalEvent } from "../schemas/event.js";
import type { KnownNoiseItem, SignalClassification } from "../schemas/incident.js";

function toIstMinutes(iso?: string): number | null {
  if (!iso || Number.isNaN(Date.parse(iso))) return null;
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return h * 60 + m;
}

function parseHhMm(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export interface NoiseClassificationOutput {
  classifications: Map<string, SignalClassification>;
  knownNoise: KnownNoiseItem[];
  transientFlaps: Array<{
    service: string;
    failedEventId: string;
    recoveredEventId?: string;
    durationSeconds?: number;
    status: "recovered" | "repeated_or_sustained";
    note: string;
  }>;
}

export function classifySignals(
  events: CanonicalEvent[],
  historicalPatterns: HistoricalPattern[],
  referenceIso = "2026-12-11T03:18:00+05:30",
): NoiseClassificationOutput {
  const classifications = new Map<string, SignalClassification>();
  const knownNoise: KnownNoiseItem[] = [];
  const transientFlaps: NoiseClassificationOutput["transientFlaps"] = [];

  // 1. Group health_check events by service to detect transient flaps vs repeated/sustained failures
  const healthChecksByService = new Map<string, CanonicalEvent[]>();
  for (const evt of events) {
    if (evt.eventType === "health_check") {
      const svc = evt.service ?? "unknown";
      const list = healthChecksByService.get(svc) ?? [];
      list.push(evt);
      healthChecksByService.set(svc, list);
    }
  }

  for (const [service, checks] of healthChecksByService.entries()) {
    const sorted = [...checks].sort((a, b) =>
      (a.occurredAt ?? a.discoveredAt).localeCompare(b.occurredAt ?? b.discoveredAt),
    );
    const failures = sorted.filter((c) => c.status === "firing");
    const recoveries = sorted.filter((c) => c.status === "recovered");

    if (failures.length === 1 && recoveries.length >= 1) {
      const failEvt = failures[0]!;
      const recEvt = recoveries.find(
        (r) =>
          Date.parse(r.occurredAt ?? r.discoveredAt) >=
          Date.parse(failEvt.occurredAt ?? failEvt.discoveredAt),
      );
      if (recEvt) {
        const durationSeconds = Math.max(
          0,
          Math.round(
            (Date.parse(recEvt.occurredAt ?? recEvt.discoveredAt) -
              Date.parse(failEvt.occurredAt ?? failEvt.discoveredAt)) /
              1000,
          ),
        );
        if (durationSeconds <= 120) {
          classifications.set(failEvt.id, "transient_flap");
          classifications.set(recEvt.id, "recovered");
          transientFlaps.push({
            service,
            failedEventId: failEvt.id,
            recoveredEventId: recEvt.id,
            durationSeconds,
            status: "recovered",
            note: `${service} healthcheck failed and recovered after ${durationSeconds}s. Preserve both events; reopen if repeated or order creation degrades.`,
          });
          continue;
        }
      }
    }

    if (failures.length > 1 || (failures.length >= 1 && recoveries.length === 0)) {
      for (const f of failures) classifications.set(f.id, "active");
      for (const r of recoveries) classifications.set(r.id, "recovered");
      transientFlaps.push({
        service,
        failedEventId: failures[0]?.id ?? sorted[0]!.id,
        recoveredEventId: recoveries[0]?.id,
        status: "repeated_or_sustained",
        note: `${service} healthcheck had ${failures.length} failure(s) with ${recoveries.length} recovery(ies); treat as active signal.`,
      });
    }
  }

  // 2. Classify remaining events (chronic patterns, informational context, recovered metrics, active signals)
  for (const evt of events) {
    if (classifications.has(evt.id)) continue;

    if (evt.eventType === "maintenance_notice" || evt.eventType === "deployment") {
      classifications.set(evt.id, "informational");
      continue;
    }

    if (evt.status === "recovered") {
      classifications.set(evt.id, "recovered");
      continue;
    }

    // Check against supplied historical chronic patterns
    const matchingPattern = historicalPatterns.find((p) => {
      if (p.service !== evt.service) return false;
      if (evt.metric?.name && p.fingerprint.includes(evt.metric.name)) return true;
      return evt.title.toLowerCase().includes("disk") && p.metricOrPattern.includes("disk");
    });

    if (matchingPattern) {
      const refMs = Date.parse(referenceIso);
      const expiresMs = Date.parse(matchingPattern.expiresAt);
      const isExpired = !Number.isNaN(expiresMs) && refMs > expiresMs;

      const istMin = toIstMinutes(evt.occurredAt ?? evt.discoveredAt);
      const startMin = parseHhMm(matchingPattern.typicalTimeWindow.startIst);
      const endMin = parseHhMm(matchingPattern.typicalTimeWindow.endIst);
      const inWindow = istMin !== null && istMin >= startMin && istMin <= endMin;

      const exceedsTypical =
        matchingPattern.typicalMaxValue !== undefined &&
        evt.metric?.value !== undefined &&
        evt.metric.value > matchingPattern.typicalMaxValue;

      const isCritical = evt.severity === "critical";

      if (!isExpired && inWindow && !exceedsTypical && !isCritical) {
        classifications.set(evt.id, "chronic_known");
        knownNoise.push({
          eventId: evt.id,
          fingerprint: evt.fingerprint ?? matchingPattern.fingerprint,
          service: evt.service ?? matchingPattern.service,
          title: evt.title,
          classification: "chronic_known",
          reason: `Matches known recurring pattern (${matchingPattern.occurrenceCount} nights during ${matchingPattern.typicalTimeWindow.startIst}-${matchingPattern.typicalTimeWindow.endIst} IST: ${matchingPattern.typicalTimeWindow.reason}).`,
          occurrenceCount: matchingPattern.occurrenceCount,
          expiresAt: matchingPattern.expiresAt,
          reopenConditions: matchingPattern.reopenConditions,
          escalated: false,
        });
      } else {
        classifications.set(evt.id, "active");
        const anomalyReasons: string[] = [];
        if (isExpired) anomalyReasons.push("known-issue expiry passed");
        if (!inWindow) anomalyReasons.push("occurred outside usual backup window");
        if (exceedsTypical) {
          anomalyReasons.push(
            `metric ${evt.metric?.value} exceeds typical max ${matchingPattern.typicalMaxValue}`,
          );
        }
        if (isCritical) anomalyReasons.push("severity escalated to critical");
        knownNoise.push({
          eventId: evt.id,
          fingerprint: evt.fingerprint ?? matchingPattern.fingerprint,
          service: evt.service ?? matchingPattern.service,
          title: evt.title,
          classification: "active",
          reason: `Reopened/escalated from chronic pattern: ${anomalyReasons.join("; ")}.`,
          occurrenceCount: matchingPattern.occurrenceCount,
          expiresAt: matchingPattern.expiresAt,
          reopenConditions: matchingPattern.reopenConditions,
          escalated: true,
        });
      }
      continue;
    }

    classifications.set(evt.id, "active");
  }

  return { classifications, knownNoise, transientFlaps };
}
