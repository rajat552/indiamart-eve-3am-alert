import type { CanonicalEvent } from "../schemas/event.js";
import type { SignalClassification } from "../schemas/incident.js";

export interface PriorityAssessment {
  priorityCandidate: "P1_candidate" | "P2_candidate" | "P3_candidate" | "low_noise";
  sevPolicyNote: string;
  reasons: string[];
}

export function assessPriority(params: {
  events: CanonicalEvent[];
  classifications: Map<string, SignalClassification>;
  hasCustomerReport: boolean;
  hasMeasuredCustomerImpact: boolean;
  affectedCriticalServices: string[];
}): PriorityAssessment {
  const {
    events,
    classifications,
    hasCustomerReport,
    hasMeasuredCustomerImpact,
    affectedCriticalServices,
  } = params;

  const activeEvents = events.filter((e) => {
    const cls = classifications.get(e.id);
    return cls === "active" || cls === "unknown";
  });

  const criticalActive = activeEvents.filter((e) => e.severity === "critical");
  const measuredCriticalActive = criticalActive.filter((e) => e.evidenceTrust === "measured");
  const warningActive = activeEvents.filter((e) => e.severity === "warning");
  const reasons: string[] = [];

  if (hasMeasuredCustomerImpact && hasCustomerReport) {
    reasons.push(
      "Both measured customer-path metrics and human-reported customer impact are present.",
    );
  } else if (hasMeasuredCustomerImpact) {
    reasons.push("Measured critical customer-path telemetry is degraded.");
  } else if (hasCustomerReport) {
    reasons.push("Human-reported customer impact requires immediate verification.");
  }

  if (affectedCriticalServices.length > 0) {
    reasons.push(`Critical services affected: ${affectedCriticalServices.join(", ")}.`);
  }

  // Never derive P1 from raw alert count alone; require measured customer-path impact or corroborated critical telemetry.
  if (
    (hasMeasuredCustomerImpact && measuredCriticalActive.length >= 1) ||
    (measuredCriticalActive.length >= 2 && affectedCriticalServices.length >= 1) ||
    (hasCustomerReport && measuredCriticalActive.length >= 1)
  ) {
    return {
      priorityCandidate: "P1_candidate",
      sevPolicyNote:
        "Labeled P1 candidate for triage urgency; final SEV/P-level is governed by your organization's official severity policy.",
      reasons,
    };
  }

  if (hasCustomerReport || criticalActive.length >= 1) {
    return {
      priorityCandidate: "P2_candidate",
      sevPolicyNote:
        "Labeled P2 candidate pending metric corroboration or reconciliation; final SEV/P-level depends on organizational policy.",
      reasons,
    };
  }

  if (warningActive.length >= 1) {
    reasons.push("Non-critical active warning signal without confirmed customer-path outage.");
    return {
      priorityCandidate: "P3_candidate",
      sevPolicyNote:
        "Labeled P3 candidate; monitor and investigate without waking unrelated teams.",
      reasons,
    };
  }

  reasons.push("Only chronic known noise, recovered flaps, or informational context present.");
  return {
    priorityCandidate: "low_noise",
    sevPolicyNote: "No active customer-impacting incident detected.",
    reasons,
  };
}
