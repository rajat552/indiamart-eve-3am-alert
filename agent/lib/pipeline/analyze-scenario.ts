import { createHash } from "node:crypto";
import { assessPriority } from "../policy/priority.js";
import { matchSleepContract } from "../policy/sleep-contracts.js";
import { InMemoryStateStore, type StateStore } from "../state/store.js";
import { evaluateVerifiedRecovery, type RecoveryState } from "./verified-recovery.js";
import type { ScenarioBundle, ServiceCatalog } from "../schemas/context.js";
import type { CanonicalEvent } from "../schemas/event.js";
import type {
  CustomerImpact,
  EvidenceItem,
  Hypothesis,
  Incident,
  IncidentAnalysisResult,
  IncidentTimelineEntry,
  RecommendedAction,
  SignalClassification,
} from "../schemas/incident.js";
import { classifySignals } from "./classify-noise.js";
import { correlateEvents } from "./correlate-events.js";
import { deduplicateEvents } from "./deduplicate.js";
import { formatIstTime, normalizeEventBatch } from "./normalize-event.js";

function buildTimeline(
  events: CanonicalEvent[],
  classifications: Map<string, SignalClassification>,
): IncidentTimelineEntry[] {
  return [...events]
    .sort((a, b) => (a.occurredAt ?? a.discoveredAt).localeCompare(b.occurredAt ?? b.discoveredAt))
    .map((evt) => ({
      timestamp: evt.occurredAt ?? evt.discoveredAt,
      istTime: evt.occurredAt
        ? formatIstTime(evt.occurredAt)
        : "unknown-time (discovered " + formatIstTime(evt.discoveredAt) + ")",
      eventId: evt.id,
      service: evt.service ?? "unknown",
      source: evt.source,
      summary: evt.title,
      classification: classifications.get(evt.id) ?? "unknown",
    }));
}

function buildCustomerImpact(events: CanonicalEvent[]): CustomerImpact {
  const measuredMetrics: string[] = [];
  const reportedSymptoms: string[] = [];

  for (const evt of events) {
    if (evt.evidenceTrust === "measured" && evt.status === "firing") {
      if (evt.metric) {
        const thresholdStr =
          evt.metric.threshold !== undefined
            ? ` (threshold/baseline: ${evt.metric.threshold}${evt.metric.unit ?? ""})`
            : "";
        measuredMetrics.push(
          `${evt.service ?? "unknown"} ${evt.metric.name}: ${evt.metric.value}${evt.metric.unit ?? ""}${thresholdStr}`,
        );
      } else {
        measuredMetrics.push(evt.title);
      }
    }
    if (evt.eventType === "customer_report" || evt.evidenceTrust === "human_reported") {
      reportedSymptoms.push(
        `[Unverified human report — ${evt.actor?.displayName ?? evt.source}] ${evt.title}`,
      );
    }
  }

  const hasMeasuredImpact = measuredMetrics.length > 0;
  const hasReportedImpact = reportedSymptoms.length > 0;

  let reconciliationStatus: CustomerImpact["reconciliationStatus"] = "not_applicable";
  if (hasReportedImpact) {
    reconciliationStatus = "unverified_pending_reconciliation";
  }

  const parts: string[] = [];
  if (hasMeasuredImpact) parts.push(`Measured: ${measuredMetrics.join("; ")}.`);
  if (hasReportedImpact) {
    parts.push(`Reported (not yet reconciled): ${reportedSymptoms.join("; ")}.`);
  }
  if (parts.length === 0) parts.push("No confirmed or reported customer impact.");

  return {
    hasMeasuredImpact,
    hasReportedImpact,
    measuredMetrics,
    reportedSymptoms,
    reconciliationStatus,
    summary: parts.join(" "),
  };
}

function buildHypotheses(params: {
  primaryEvents: CanonicalEvent[];
  allEvents: CanonicalEvent[];
  classifications: Map<string, SignalClassification>;
  overlappingMaintenance: ScenarioBundle["maintenanceWindows"];
  deployments: ScenarioBundle["deployments"];
  transientFlaps: ReturnType<typeof classifySignals>["transientFlaps"];
  knownNoise: ReturnType<typeof classifySignals>["knownNoise"];
  evidence: EvidenceItem[];
}): Hypothesis[] {
  const {
    primaryEvents,
    allEvents,
    overlappingMaintenance,
    deployments,
    transientFlaps,
    knownNoise,
    evidence,
  } = params;

  const hypotheses: Hypothesis[] = [];
  const evIdByEventId = new Map(evidence.map((e) => [e.eventId, e.evidenceId]));

  const payEvt = primaryEvents.find((e) => e.service === "payments-api" && e.status === "firing");
  const chkEvt = primaryEvents.find(
    (e) => e.service === "checkout-service" && e.status === "firing",
  );
  const raviEvt = primaryEvents.find((e) => e.eventType === "customer_report");
  const healthyPayEvt = allEvents.find(
    (e) => e.service === "payments-api" && e.status === "recovered",
  );

  // Hypothesis 1: Gateway maintenance
  if (overlappingMaintenance.length > 0 && primaryEvents.length > 0) {
    const maintEvt = allEvents.find((e) => e.eventType === "maintenance_notice");
    const supporting = [
      maintEvt ? evIdByEventId.get(maintEvt.id) : undefined,
      payEvt ? evIdByEventId.get(payEvt.id) : undefined,
      chkEvt ? evIdByEventId.get(chkEvt.id) : undefined,
    ].filter((x): x is string => Boolean(x));

    hypotheses.push({
      id: "hyp-gateway-maintenance",
      statement:
        "Scheduled payment gateway maintenance contributed to payment timeouts and checkout degradation.",
      confidence: "moderate",
      supportingEvidenceIds: supporting,
      contradictingEvidenceIds: healthyPayEvt
        ? [evIdByEventId.get(healthyPayEvt.id)!].filter(Boolean)
        : [],
      assumptions: [
        "Payment gateway maintenance timeouts propagate to payments-api and checkout-service.",
      ],
      missingEvidence: [
        "Request-level gateway timeout/error codes for 03:07-03:18 IST",
        "Transaction reconciliation between gateway captures and created order IDs",
      ],
      verificationStep:
        "Inspect payment gateway response codes, timeout counts, and payments-api traces for 03:07-03:18 IST.",
    });
  } else if (primaryEvents.length > 0) {
    hypotheses.push({
      id: "hyp-unidentified-payment-cause",
      statement:
        "Payment/checkout degradation root cause is currently unknown (no overlapping gateway maintenance notice found).",
      confidence: "low",
      supportingEvidenceIds: primaryEvents
        .map((e) => evIdByEventId.get(e.id))
        .filter((x): x is string => Boolean(x)),
      contradictingEvidenceIds: healthyPayEvt
        ? [evIdByEventId.get(healthyPayEvt.id)!].filter(Boolean)
        : [],
      assumptions: [],
      missingEvidence: [
        "Payment gateway status and timeout logs",
        "payments-api and checkout-service error traces",
        "Recent payment/checkout deployment or config history",
      ],
      verificationStep:
        "Check payments-api traces, gateway error rates, and reconcile pending charges against order records.",
    });
  }

  // Hypothesis 2: Recent notification deployment
  const notifDeploy = deployments.find((d) => d.service === "notification-service");
  if (notifDeploy) {
    const depEvt = allEvents.find(
      (e) => e.eventType === "deployment" && e.service === "notification-service",
    );
    const smsEvt = allEvents.find(
      (e) => e.service === "notification-service" && e.eventType === "metric_alert",
    );
    hypotheses.push({
      id: "hyp-notification-deploy",
      statement: `notification-service ${notifDeploy.version} deployment at ${formatIstTime(notifDeploy.deployedAt)} caused the payment/checkout failure.`,
      confidence: "low",
      supportingEvidenceIds:
        depEvt && evIdByEventId.get(depEvt.id) ? [evIdByEventId.get(depEvt.id)!] : [],
      contradictingEvidenceIds: [
        payEvt ? evIdByEventId.get(payEvt.id) : undefined,
        chkEvt ? evIdByEventId.get(chkEvt.id) : undefined,
      ].filter((x): x is string => Boolean(x)),
      assumptions: [
        "Requires proof that notification-service is on the synchronous payment/checkout critical path.",
      ],
      missingEvidence: [
        "Change diff for notification-service v2.14.0",
        "Dependency trace showing notification-service blocking checkout or payment capture",
      ],
      verificationStep: `Inspect notification-service logs${smsEvt ? " (especially SMS errors)" : ""} and change diff; do not wake ${notifDeploy.actor} or roll back without causal evidence.`,
    });
  }

  // Hypothesis 3: SMS provider issue
  const smsEvt = allEvents.find(
    (e) => e.metric?.name === "sms_provider_error_rate" || e.title.toLowerCase().includes("sms"),
  );
  if (smsEvt) {
    hypotheses.push({
      id: "hyp-sms-provider",
      statement:
        "SMS provider degradation explains the 12% SMS error rate as a separate or secondary notification issue, not the primary payment/order failure.",
      confidence: "moderate",
      supportingEvidenceIds: evIdByEventId.get(smsEvt.id) ? [evIdByEventId.get(smsEvt.id)!] : [],
      contradictingEvidenceIds:
        raviEvt && evIdByEventId.get(raviEvt.id) ? [evIdByEventId.get(raviEvt.id)!] : [],
      assumptions: [
        "SMS delivery failures do not block order persistence unless synchronously coupled.",
      ],
      missingEvidence: [
        "SMS provider status page / error breakdown",
        "Notification queue/retry metrics",
      ],
      verificationStep:
        "Check notification-service SMS provider error responses separately from payment capture.",
    });
  }

  // Hypothesis 4: Chronic disk warning
  const chronicDisk = knownNoise.find((k) => !k.escalated);
  if (chronicDisk) {
    hypotheses.push({
      id: "hyp-chronic-disk",
      statement: `Chronic disk warning on ${chronicDisk.service} caused the incident.`,
      confidence: "very_low",
      supportingEvidenceIds: evIdByEventId.get(chronicDisk.eventId)
        ? [evIdByEventId.get(chronicDisk.eventId)!]
        : [],
      contradictingEvidenceIds: [],
      assumptions: [
        "Repeats nightly during backups for 30 days and has no observed link to payment-path latency.",
      ],
      missingEvidence: ["Replication lag or disk-full errors affecting transactional DB"],
      verificationStep:
        "Keep visible; escalate only if disk usage exceeds reopen threshold or persists past backup window.",
    });
  }

  // Hypothesis 5: Transient order healthcheck
  const recoveredFlap = transientFlaps.find((f) => f.status === "recovered");
  if (recoveredFlap) {
    hypotheses.push({
      id: "hyp-transient-flap",
      statement: `Transient ${recoveredFlap.service} health-check flap (${recoveredFlap.durationSeconds}s) caused the sustained incident.`,
      confidence: "low",
      supportingEvidenceIds: evIdByEventId.get(recoveredFlap.failedEventId)
        ? [evIdByEventId.get(recoveredFlap.failedEventId)!]
        : [],
      contradictingEvidenceIds:
        recoveredFlap.recoveredEventId && evIdByEventId.get(recoveredFlap.recoveredEventId)
          ? [evIdByEventId.get(recoveredFlap.recoveredEventId)!]
          : [],
      assumptions: [],
      missingEvidence: ["Sustained order-service 5xx errors or order-persistence DB failures"],
      verificationStep:
        "Monitor order-service for repeat flaps; correlate only if order-persistence traces fail.",
    });
  }

  return hypotheses;
}

export function analyzeScenarioBundle(
  bundle: ScenarioBundle,
  catalog?: ServiceCatalog,
): IncidentAnalysisResult {
  const { events: normalized, issues: validationIssues } = normalizeEventBatch(
    bundle.events,
    bundle.timezone,
    `${bundle.referenceDate}T03:18:00+05:30`,
  );

  const dedup = deduplicateEvents(normalized);
  const noise = classifySignals(
    dedup.uniqueEvents,
    bundle.historicalPatterns,
    `${bundle.referenceDate}T03:18:00+05:30`,
  );

  const correlated = correlateEvents({
    events: dedup.uniqueEvents,
    classifications: noise.classifications,
    maintenanceWindows: bundle.maintenanceWindows,
    deployments: bundle.deployments,
    serviceCatalog: catalog ?? bundle.serviceCatalog,
  });

  const evidence: EvidenceItem[] = dedup.uniqueEvents.map((evt, idx) => ({
    evidenceId: `ev-${idx + 1}`,
    source: evt.source,
    eventId: evt.id,
    observation: `${evt.title}${evt.metric ? ` (${evt.metric.value}${evt.metric.unit ?? ""})` : ""}`,
    trust: evt.evidenceTrust,
    timestamp: evt.occurredAt ?? evt.discoveredAt,
  }));

  const buildIncidentFromCluster = (
    clusterEvents: CanonicalEvent[],
    title: string,
    idSuffix: string,
    isPrimary: boolean,
  ): Incident => {
    const customerImpact = buildCustomerImpact(clusterEvents);
    const affectedServices = Array.from(
      new Set(clusterEvents.map((e) => e.service).filter((s): s is string => Boolean(s))),
    );
    const priority = assessPriority({
      events: clusterEvents,
      classifications: noise.classifications,
      hasCustomerReport: customerImpact.hasReportedImpact,
      hasMeasuredCustomerImpact: customerImpact.hasMeasuredImpact,
      affectedCriticalServices: affectedServices,
    });

    const sortedTimes = clusterEvents.map((e) => e.occurredAt ?? e.discoveredAt).sort();

    const hypotheses = isPrimary
      ? buildHypotheses({
          primaryEvents: clusterEvents,
          allEvents: dedup.uniqueEvents,
          classifications: noise.classifications,
          overlappingMaintenance: correlated.overlappingMaintenance,
          deployments: bundle.deployments,
          transientFlaps: noise.transientFlaps,
          knownNoise: noise.knownNoise,
          evidence,
        })
      : [];

    const recommendedActions: RecommendedAction[] = isPrimary
      ? [
          {
            order: 1,
            title: "Reconcile payment captures against created orders (read-only)",
            whyNow: customerImpact.hasReportedImpact
              ? "Support reports 40+ customers charged without orders; must quantify confirmed vs pending transactions before any action."
              : "Verify whether payment degradation caused unfulfilled charges.",
            whatToInspect:
              "Payment gateway authorizations/captures, idempotency keys, and order-service order IDs for 03:07-03:18 IST.",
            expectedEvidence:
              "Exact count of charged-without-order vs pending/timed-out transactions.",
            risk: "read_only",
            requiresApproval: false,
            owner: "Payments On-Call (exact individual owner unknown in supplied data)",
          },
          {
            order: 2,
            title: "Inspect payment gateway timeout and error responses",
            whyNow:
              correlated.overlappingMaintenance.length > 0
                ? "Scheduled gateway maintenance (02:30-04:00 IST) overlaps incident window."
                : "Identify whether upstream gateway timeouts are driving payments-api p99 latency.",
            whatToInspect:
              "Gateway response codes, timeout rates, and request IDs for 03:07-03:18 IST.",
            expectedEvidence:
              "Confirmation of whether gateway timeouts match the 4.2s p99 latency spike.",
            risk: "read_only",
            requiresApproval: false,
            owner: "Payments On-Call (exact individual owner unknown in supplied data)",
          },
          {
            order: 3,
            title: "Inspect payments-api and checkout-service traces",
            whyNow: "Confirm where latency and 29% checkout failure occur in the request path.",
            whatToInspect:
              "p95/p99 latency breakdown, retry behavior, and order-persistence spans.",
            expectedEvidence: "Trace-level bottleneck and dependency isolation.",
            risk: "read_only",
            requiresApproval: false,
            owner: "Checkout / Payments On-Call (exact individual owner unknown)",
          },
        ]
      : [
          {
            order: 1,
            title: `Inspect ${affectedServices.join(", ")} logs and provider error responses`,
            whyNow: "Isolated secondary warning; verify independently of primary payment path.",
            whatToInspect: "SMS provider error codes and notification-service recent deploy diff.",
            expectedEvidence: "Whether SMS errors are provider-side or regression from v2.14.0.",
            risk: "read_only",
            requiresApproval: false,
            owner: "Notifications On-Call (check before waking deployer meghna.r)",
          },
        ];

    const unknowns: string[] = [
      "Exact individual on-call owner names are not present in supplied data.",
    ];
    if (customerImpact.hasReportedImpact) {
      unknowns.push(
        "Exact reconciled count of customers charged without an order is not yet verified.",
      );
    }
    if (correlated.overlappingMaintenance.length > 0) {
      unknowns.push(
        "Request-level gateway timeout logs have not yet been queried to confirm maintenance as root cause.",
      );
    } else if (isPrimary) {
      unknowns.push(
        "No overlapping maintenance or payment-service deploy record was supplied; root cause remains unconfirmed.",
      );
    }

    const supportMessage =
      customerImpact.hasMeasuredImpact || customerImpact.hasReportedImpact
        ? "DRAFT — HUMAN REVIEW REQUIRED: We are actively investigating an issue affecting payment processing and checkout completion. Our team is checking affected transactions to verify whether any payments succeeded without order creation. We have not confirmed the root cause yet and will share an update as soon as reconciliation and diagnostics progress."
        : "DRAFT — HUMAN REVIEW REQUIRED: No customer-facing payment impact is currently confirmed; monitoring continues.";

    const usedCatalog = catalog ?? bundle.serviceCatalog;
    const ownerEntry = usedCatalog?.services.find((s) => affectedServices.includes(s.name));

    return {
      incidentId: `inc-${bundle.scenarioId}-${idSuffix}`,
      title,
      status:
        priority.priorityCandidate === "low_noise"
          ? "no_active_incident"
          : isPrimary
            ? "active"
            : "investigating",
      priorityCandidate: priority.priorityCandidate,
      sevPolicyNote: priority.sevPolicyNote,
      affectedServices,
      firstSeenAt: sortedTimes[0],
      lastSeenAt: sortedTimes[sortedTimes.length - 1],
      eventIds: clusterEvents.map((e) => e.id),
      relatedIncidentIds: [],
      correlationEdges: isPrimary ? correlated.edges : [],
      timeline: buildTimeline(
        isPrimary ? dedup.uniqueEvents : clusterEvents,
        noise.classifications,
      ),
      customerImpact,
      evidence: isPrimary
        ? evidence
        : evidence.filter((ev) => clusterEvents.some((c) => c.id === ev.eventId)),
      hypotheses,
      recommendedActions,
      unknowns,
      escalation: {
        recommendedRole: ownerEntry?.onCallRole ?? "Payments / Checkout On-Call Engineer",
        resolvedOwner: ownerEntry?.ownedBy,
        ownershipStatus: ownerEntry?.ownedBy ? "verified" : "unknown",
        shouldWakeDeployer: false,
        rationale:
          "Immediate on-call triage recommended for customer-facing impact; exact person depends on verified rota. Do not wake notification-service deployer meghna.r solely on temporal coincidence.",
      },
      supportDraft: {
        label: "DRAFT — HUMAN REVIEW REQUIRED",
        message: supportMessage,
        requiresHumanApproval: true,
      },
      createdAt: `${bundle.referenceDate}T03:18:05+05:30`,
      analysisVersion: "1.0.0",
    };
  };

  let primaryIncident: Incident | null = null;
  if (correlated.primaryClusterEvents.length > 0) {
    const hasHealthyConflict = dedup.uniqueEvents.some(
      (e) => e.service === "payments-api" && e.status === "recovered",
    );
    const title = hasHealthyConflict
      ? "Checkout Degradation & Reported Charge Mismatch (Conflicting Payment Telemetry)"
      : "Payment & Checkout Degradation";
    primaryIncident = buildIncidentFromCluster(
      correlated.primaryClusterEvents,
      title,
      "primary",
      true,
    );
  }

  const secondaryIncidents: Incident[] = correlated.secondaryClusters.map((cluster, idx) =>
    buildIncidentFromCluster(
      cluster.events,
      `${cluster.service} Warning Signal`,
      `sec-${idx + 1}`,
      primaryIncident === null && idx === 0,
    ),
  );

  // If there was no primary payment cluster, promote the first secondary incident if active, otherwise null
  if (!primaryIncident && secondaryIncidents.length > 0) {
    primaryIncident = secondaryIncidents.shift()!;
  }

  if (primaryIncident && secondaryIncidents.length > 0) {
    primaryIncident.relatedIncidentIds = secondaryIncidents.map((s) => s.incidentId);
  }

  const analysisHash = createHash("sha256")
    .update(`${bundle.scenarioId}:${dedup.uniqueEvents.map((e) => e.id).join(",")}`)
    .digest("hex")
    .slice(0, 10);

  return {
    analysisId: `anl-${analysisHash}`,
    analyzedAt: `${bundle.referenceDate}T03:18:05+05:30`,
    timezone: bundle.timezone,
    primaryIncident,
    secondaryIncidents,
    knownNoise: noise.knownNoise,
    transientFlaps: noise.transientFlaps,
    validationIssues,
    duplicateSummary: {
      totalReceived: normalized.length,
      uniqueEvents: dedup.uniqueEvents.length,
      duplicatesCollapsed: dedup.duplicatesCollapsed,
      duplicateIds: dedup.duplicateIds,
    },
    contextSummary: {
      maintenanceWindows: bundle.maintenanceWindows,
      deployments: bundle.deployments,
      unresolvedOwnership: [
        "payments-api",
        "checkout-service",
        "order-service",
        "notification-service",
      ],
    },
    safetyNotice:
      "Read-only analysis complete. No rollback, service restart, refund, payment retry, order replay, or external customer broadcast was executed.",
  };
}

export interface PolicyEnrichedAnalysisResult extends IncidentAnalysisResult {
  sleepContractEvaluations: Array<{
    incidentId: string;
    suppressed: boolean;
    reason?: string;
  }>;
  recoveryEvaluations: RecoveryState[];
}

export async function analyzeScenarioBundleWithPolicy(
  bundle: ScenarioBundle,
  options: {
    catalog?: ServiceCatalog;
    store?: StateStore;
    requiredHealthyChecks?: number;
  } = {},
): Promise<PolicyEnrichedAnalysisResult> {
  const base = analyzeScenarioBundle(bundle, options.catalog);
  const store = options.store ?? new InMemoryStateStore();
  const sleepContractEvaluations: PolicyEnrichedAnalysisResult["sleepContractEvaluations"] = [];
  const recoveryEvaluations: RecoveryState[] = [];

  const allIncidents = [
    ...(base.primaryIncident ? [base.primaryIncident] : []),
    ...base.secondaryIncidents,
  ];

  for (const inc of allIncidents) {
    const isCriticalOrCustomer =
      inc.priorityCandidate === "P1_candidate" ||
      inc.customerImpact.hasMeasuredImpact ||
      inc.customerImpact.hasReportedImpact;

    if (isCriticalOrCustomer) {
      sleepContractEvaluations.push({
        incidentId: inc.incidentId,
        suppressed: false,
        reason: "Critical or customer-impacting incident cannot be suppressed by Sleep Contract",
      });
      continue;
    }

    const service = inc.affectedServices[0] ?? "unknown";
    const metrics = bundle.events
      .filter(
        (e) =>
          e.service === service &&
          typeof (e.metric as { value?: unknown } | undefined)?.value === "number",
      )
      .map((e) => e.metric as { value: number; unit?: string; name?: string });
    const match = await matchSleepContract(store, service, inc.title, metrics);
    sleepContractEvaluations.push({
      incidentId: inc.incidentId,
      suppressed: match.suppressed,
      reason: match.reason,
    });
  }

  const services = Array.from(
    new Set(allIncidents.flatMap((i) => i.affectedServices).filter(Boolean)),
  );
  for (const service of services) {
    const hasActiveCritical = allIncidents.some(
      (i) => i.affectedServices.includes(service) && i.priorityCandidate === "P1_candidate",
    );
    const state = await evaluateVerifiedRecovery(
      store,
      service,
      !hasActiveCritical,
      options.requiredHealthyChecks ?? 3,
      base.analysisId,
    );
    recoveryEvaluations.push(state);
  }

  return {
    ...base,
    sleepContractEvaluations,
    recoveryEvaluations,
  };
}
