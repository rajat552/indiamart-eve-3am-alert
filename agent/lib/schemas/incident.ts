import { z } from "zod";
import { EvidenceTrustSchema, ValidationIssueSchema } from "./event.js";
import { DeploymentRecordSchema, MaintenanceWindowSchema } from "./context.js";

export const SignalClassificationSchema = z.enum([
  "active",
  "recovered",
  "chronic_known",
  "transient_flap",
  "informational",
  "unknown",
]);
export type SignalClassification = z.infer<typeof SignalClassificationSchema>;

export const CorrelationReasonCodeSchema = z.enum([
  "same_user_journey",
  "known_dependency",
  "same_service",
  "temporal_overlap",
  "shared_transaction_symptom",
  "context_only",
]);
export type CorrelationReasonCode = z.infer<typeof CorrelationReasonCodeSchema>;

export const CorrelationEdgeSchema = z.object({
  fromEventId: z.string(),
  toEventId: z.string(),
  reasonCode: CorrelationReasonCodeSchema,
  inferred: z.boolean(),
  note: z.string(),
});
export type CorrelationEdge = z.infer<typeof CorrelationEdgeSchema>;

export const ConfidenceLabelSchema = z.enum([
  "very_low",
  "low",
  "moderate",
  "strong",
]);
export type ConfidenceLabel = z.infer<typeof ConfidenceLabelSchema>;

export const EvidenceItemSchema = z.object({
  evidenceId: z.string(),
  source: z.string(),
  eventId: z.string(),
  observation: z.string(),
  trust: EvidenceTrustSchema,
  timestamp: z.string(),
});
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;

export const HypothesisSchema = z.object({
  id: z.string(),
  statement: z.string(),
  confidence: ConfidenceLabelSchema,
  supportingEvidenceIds: z.array(z.string()),
  contradictingEvidenceIds: z.array(z.string()),
  assumptions: z.array(z.string()),
  missingEvidence: z.array(z.string()),
  verificationStep: z.string(),
});
export type Hypothesis = z.infer<typeof HypothesisSchema>;

export const RecommendedActionSchema = z.object({
  order: z.number().int().positive(),
  title: z.string(),
  whyNow: z.string(),
  whatToInspect: z.string(),
  expectedEvidence: z.string(),
  risk: z.enum(["read_only", "draft_only", "requires_human_approval"]),
  requiresApproval: z.boolean(),
  owner: z.string(),
});
export type RecommendedAction = z.infer<typeof RecommendedActionSchema>;

export const IncidentTimelineEntrySchema = z.object({
  timestamp: z.string(),
  istTime: z.string(),
  eventId: z.string(),
  service: z.string(),
  source: z.string(),
  summary: z.string(),
  classification: SignalClassificationSchema,
});
export type IncidentTimelineEntry = z.infer<typeof IncidentTimelineEntrySchema>;

export const CustomerImpactSchema = z.object({
  hasMeasuredImpact: z.boolean(),
  hasReportedImpact: z.boolean(),
  measuredMetrics: z.array(z.string()),
  reportedSymptoms: z.array(z.string()),
  reconciliationStatus: z.enum(["not_applicable", "unverified_pending_reconciliation", "reconciled"]),
  summary: z.string(),
});
export type CustomerImpact = z.infer<typeof CustomerImpactSchema>;

export const KnownNoiseItemSchema = z.object({
  eventId: z.string(),
  fingerprint: z.string(),
  service: z.string(),
  title: z.string(),
  classification: SignalClassificationSchema,
  reason: z.string(),
  occurrenceCount: z.number().int().nonnegative().optional(),
  expiresAt: z.string().optional(),
  reopenConditions: z.array(z.string()),
  escalated: z.boolean(),
});
export type KnownNoiseItem = z.infer<typeof KnownNoiseItemSchema>;

export const IncidentSchema = z.object({
  incidentId: z.string(),
  title: z.string(),
  status: z.enum(["active", "investigating", "monitoring", "no_active_incident"]),
  priorityCandidate: z.enum(["P1_candidate", "P2_candidate", "P3_candidate", "low_noise"]),
  sevPolicyNote: z.string(),
  affectedServices: z.array(z.string()),
  firstSeenAt: z.string().optional(),
  lastSeenAt: z.string().optional(),
  eventIds: z.array(z.string()),
  relatedIncidentIds: z.array(z.string()),
  correlationEdges: z.array(CorrelationEdgeSchema),
  timeline: z.array(IncidentTimelineEntrySchema),
  customerImpact: CustomerImpactSchema,
  evidence: z.array(EvidenceItemSchema),
  hypotheses: z.array(HypothesisSchema),
  recommendedActions: z.array(RecommendedActionSchema),
  unknowns: z.array(z.string()),
  escalation: z.object({
    recommendedRole: z.string(),
    resolvedOwner: z.string().optional(),
    ownershipStatus: z.enum(["verified", "unknown"]),
    shouldWakeDeployer: z.boolean(),
    rationale: z.string(),
  }),
  supportDraft: z.object({
    label: z.literal("DRAFT — HUMAN REVIEW REQUIRED"),
    message: z.string(),
    requiresHumanApproval: z.literal(true),
  }),
  createdAt: z.string(),
  analysisVersion: z.string(),
});
export type Incident = z.infer<typeof IncidentSchema>;

export const IncidentAnalysisResultSchema = z.object({
  analysisId: z.string(),
  analyzedAt: z.string(),
  timezone: z.string(),
  primaryIncident: IncidentSchema.nullable(),
  secondaryIncidents: z.array(IncidentSchema),
  knownNoise: z.array(KnownNoiseItemSchema),
  transientFlaps: z.array(
    z.object({
      service: z.string(),
      failedEventId: z.string(),
      recoveredEventId: z.string().optional(),
      durationSeconds: z.number().optional(),
      status: z.enum(["recovered", "repeated_or_sustained"]),
      note: z.string(),
    }),
  ),
  validationIssues: z.array(ValidationIssueSchema),
  duplicateSummary: z.object({
    totalReceived: z.number().int().nonnegative(),
    uniqueEvents: z.number().int().nonnegative(),
    duplicatesCollapsed: z.number().int().nonnegative(),
    duplicateIds: z.array(z.string()),
  }),
  contextSummary: z.object({
    maintenanceWindows: z.array(MaintenanceWindowSchema),
    deployments: z.array(DeploymentRecordSchema),
    unresolvedOwnership: z.array(z.string()),
  }),
  safetyNotice: z.string(),
});
export type IncidentAnalysisResult = z.infer<typeof IncidentAnalysisResultSchema>;
