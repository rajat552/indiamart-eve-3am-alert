import { createHash } from "node:crypto";
import type { CanonicalEvent } from "../schemas/event.js";

export function computeEventFingerprint(event: CanonicalEvent): string {
  const metricKey = event.metric?.name ?? "";
  const base = [
    event.source,
    event.service ?? "unknown",
    event.eventType,
    metricKey,
    event.status,
    event.title.toLowerCase().trim(),
  ].join("|");

  return createHash("sha256").update(base).digest("hex").slice(0, 16);
}

export function deduplicateEvents(events: CanonicalEvent[]): {
  uniqueEvents: CanonicalEvent[];
  duplicatesCollapsed: number;
  duplicateIds: string[];
} {
  const bySourceEventKey = new Map<string, CanonicalEvent>();
  const byContentKey = new Map<string, CanonicalEvent>();
  const uniqueEvents: CanonicalEvent[] = [];
  const duplicateIds: string[] = [];
  let duplicatesCollapsed = 0;

  for (const evt of events) {
    const fingerprint = computeEventFingerprint(evt);
    const enriched: CanonicalEvent = { ...evt, fingerprint };

    // Prefer source-native event IDs, but never collapse distinct status transitions (e.g. firing vs recovered)
    const sourceKey = evt.sourceEventId ? `${evt.source}:${evt.sourceEventId}:${evt.status}` : null;
    const timeBucket = evt.occurredAt ? evt.occurredAt.slice(0, 16) : "no-time";
    const contentKey = `${fingerprint}:${timeBucket}`;

    const existing =
      (sourceKey ? bySourceEventKey.get(sourceKey) : undefined) ?? byContentKey.get(contentKey);

    if (existing) {
      duplicatesCollapsed += 1;
      duplicateIds.push(enriched.id);
      existing.duplicateCount = (existing.duplicateCount ?? 1) + 1;
      continue;
    }

    enriched.duplicateCount = 1;
    if (sourceKey) bySourceEventKey.set(sourceKey, enriched);
    byContentKey.set(contentKey, enriched);
    uniqueEvents.push(enriched);
  }

  return {
    uniqueEvents,
    duplicatesCollapsed,
    duplicateIds,
  };
}
