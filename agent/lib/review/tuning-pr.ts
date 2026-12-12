export interface ChronicNoiseCandidate {
  service: string;
  alertName: string;
  occurrences30d: number;
  suggestedRule: string;
}

export interface DraftTuningPr {
  title: string;
  draft: true;
  dryRunValidated: boolean;
  body: string;
}

export function buildDraftTuningPr(candidates: ChronicNoiseCandidate[]): DraftTuningPr {
  const lines = [
    "## Overnight Chronic Noise Tuning Proposal (DRAFT — HUMAN REVIEW REQUIRED)",
    "",
    "No production alert rules were modified automatically.",
    "",
    "| Service | Alert | 30d Occurrences | Suggested Rule |",
    "| :--- | :--- | ---: | :--- |",
    ...candidates.map(
      (c) => `| ${c.service} | ${c.alertName} | ${c.occurrences30d} | ${c.suggestedRule} |`,
    ),
  ];

  return {
    title: `chore(alerts): tune ${candidates.length} chronic noisy alert(s)`,
    draft: true,
    dryRunValidated: candidates.length > 0,
    body: lines.join("\n"),
  };
}
