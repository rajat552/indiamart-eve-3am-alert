import { z } from "zod";

export const MaintenanceWindowSchema = z.object({
  id: z.string().min(1),
  provider: z.string().min(1),
  service: z.string().optional(),
  sentAt: z.string().min(1),
  discoveredAt: z.string().min(1),
  validFrom: z.string().min(1),
  validUntil: z.string().min(1),
  timezone: z.string().default("Asia/Kolkata"),
  expectedImpact: z.string().min(1),
  source: z.string().min(1),
  confidence: z.enum(["low", "moderate", "high"]).default("moderate"),
});
export type MaintenanceWindow = z.infer<typeof MaintenanceWindowSchema>;

export const DeploymentRecordSchema = z.object({
  id: z.string().min(1),
  service: z.string().min(1),
  version: z.string().min(1),
  deployedAt: z.string().min(1),
  actor: z.string().min(1),
  environment: z.string().default("production"),
  changeReference: z.string().optional(),
  source: z.string().min(1),
});
export type DeploymentRecord = z.infer<typeof DeploymentRecordSchema>;

export const ServiceDefinitionSchema = z.object({
  name: z.string().min(1),
  aliases: z.array(z.string()).default([]),
  tier: z.enum(["tier-0", "tier-1", "tier-2", "unknown"]).default("unknown"),
  criticalUserJourneys: z.array(z.string()).default([]),
  dependsOn: z.array(z.string()).default([]),
  ownedBy: z.string().optional(),
  onCallRole: z.string().optional(),
  runbookIds: z.array(z.string()).default([]),
  assumedForDemo: z.boolean().default(false),
});
export type ServiceDefinition = z.infer<typeof ServiceDefinitionSchema>;

export const ServiceCatalogSchema = z.object({
  synthetic: z.boolean().default(true),
  note: z.string(),
  services: z.array(ServiceDefinitionSchema),
});
export type ServiceCatalog = z.infer<typeof ServiceCatalogSchema>;

export const HistoricalPatternSchema = z.object({
  fingerprint: z.string().min(1),
  service: z.string().min(1),
  metricOrPattern: z.string().min(1),
  firstSeen: z.string().min(1),
  lastSeen: z.string().min(1),
  occurrenceCount: z.number().int().nonnegative(),
  typicalTimeWindow: z.object({
    startIst: z.string(),
    endIst: z.string(),
    reason: z.string(),
  }),
  typicalMaxValue: z.number().optional(),
  recoveryPattern: z.string(),
  knownIssueStatus: z.enum(["active_known_noise", "expired", "escalated"]),
  expiresAt: z.string().min(1),
  reopenConditions: z.array(z.string()).min(1),
});
export type HistoricalPattern = z.infer<typeof HistoricalPatternSchema>;

export const ScenarioBundleSchema = z.object({
  scenarioId: z.string().min(1),
  name: z.string().min(1),
  description: z.string().min(1),
  synthetic: z.literal(true),
  timezone: z.string().default("Asia/Kolkata"),
  referenceDate: z.string().min(1),
  events: z.array(z.record(z.string(), z.unknown())),
  maintenanceWindows: z.array(MaintenanceWindowSchema).default([]),
  deployments: z.array(DeploymentRecordSchema).default([]),
  historicalPatterns: z.array(HistoricalPatternSchema).default([]),
  serviceCatalog: ServiceCatalogSchema.optional(),
});
export type ScenarioBundle = z.infer<typeof ScenarioBundleSchema>;
