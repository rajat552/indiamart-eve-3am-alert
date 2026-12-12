import type { StateStore } from "./store.js";

export interface TimelineEntry {
  timestamp: string;
  actor: string;
  event: string;
  details?: string;
}

export interface IncidentTimeline {
  incidentId: string;
  title: string;
  urgency: string;
  entries: TimelineEntry[];
}

export async function appendTimelineEntry(
  store: StateStore,
  incidentId: string,
  title: string,
  urgency: string,
  entry: TimelineEntry,
): Promise<IncidentTimeline> {
  const key = `timeline:${incidentId}`;
  const existing = await store.get<IncidentTimeline>(key);
  const timeline: IncidentTimeline = existing ?? {
    incidentId,
    title,
    urgency,
    entries: [],
  };
  timeline.entries.push(entry);
  await store.set(key, timeline, 7 * 24 * 60 * 60 * 1000);
  return timeline;
}

export function exportTimelineMarkdown(timeline: IncidentTimeline): string {
  const lines = [
    `# ${timeline.title} (${timeline.incidentId})`,
    `**Urgency:** ${timeline.urgency}`,
    "",
    "## Timeline",
    ...timeline.entries.map(
      (e) => `- **${e.timestamp}** [${e.actor}]: ${e.event}${e.details ? ` — ${e.details}` : ""}`,
    ),
  ];
  return lines.join("\n");
}
