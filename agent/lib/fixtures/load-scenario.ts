import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  ScenarioBundleSchema,
  ServiceCatalogSchema,
  type ScenarioBundle,
  type ServiceCatalog,
} from "../schemas/context.js";
import type { IncidentAnalysisResult } from "../schemas/incident.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveRepoRoot(): string {
  const candidates = [
    process.cwd(),
    path.resolve(__dirname, "../../.."),
    path.resolve(__dirname, "../../../.."),
  ];
  for (const dir of candidates) {
    if (existsSync(path.join(dir, "fixtures", "service-catalog.example.json"))) {
      return dir;
    }
  }
  return process.cwd();
}

const REPO_ROOT = resolveRepoRoot();

const analysisCache = new Map<string, IncidentAnalysisResult>();

export function saveAnalysisResult(result: IncidentAnalysisResult): void {
  analysisCache.set(result.analysisId, result);
  if (result.primaryIncident) {
    analysisCache.set(result.primaryIncident.incidentId, result);
  }
  for (const sec of result.secondaryIncidents) {
    analysisCache.set(sec.incidentId, result);
  }
}

export function getAnalysisResult(id: string): IncidentAnalysisResult | undefined {
  return analysisCache.get(id);
}

export const AVAILABLE_SCENARIOS = [
  "01-tonights-nine-alerts",
  "02-payment-outage-no-maintenance",
  "03-maintenance-no-customer-impact",
  "04-chronic-disk-only",
  "05-notification-deploy-sms-only",
  "06-support-report-with-missing-metrics",
  "07-conflicting-signals",
  "08-duplicate-and-replayed-alerts",
] as const;

export async function loadScenarioFixture(scenarioId: string): Promise<ScenarioBundle> {
  const safeId = scenarioId.replace(/[^a-zA-Z0-9_-]/g, "");
  const filePath = path.join(REPO_ROOT, "fixtures", "scenarios", `${safeId}.json`);
  const raw = await readFile(filePath, "utf8");
  return ScenarioBundleSchema.parse(JSON.parse(raw));
}

export async function loadServiceCatalog(): Promise<ServiceCatalog> {
  const filePath = path.join(REPO_ROOT, "fixtures", "service-catalog.example.json");
  const raw = await readFile(filePath, "utf8");
  return ServiceCatalogSchema.parse(JSON.parse(raw));
}
