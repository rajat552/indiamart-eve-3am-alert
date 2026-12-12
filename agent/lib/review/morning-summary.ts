import type { IncidentTimeline } from "../state/timelines.js";
import type { ChronicNoiseCandidate } from "./tuning-pr.js";

export function buildMorningSummaryReport(params: {
  date: string;
  incidents: IncidentTimeline[];
  suppressedNoiseCount: number;
  tuningCandidates: ChronicNoiseCandidate[];
}): string {
  const lines = [
    `# Overnight On-Call Summary (${params.date})`,
    "",
    `- **Active / Handled Incidents:** ${params.incidents.length}`,
    `- **Suppressed Chronic Noise Alerts:** ${params.suppressedNoiseCount}`,
    `- **Alert-Tuning Candidates:** ${params.tuningCandidates.length}`,
    "",
    "## Incidents",
    ...(params.incidents.length > 0
      ? params.incidents.map((i) => `- **${i.title}** (${i.incidentId}, ${i.urgency})`)
      : ["- None"]),
  ];
  return lines.join("\n");
}
