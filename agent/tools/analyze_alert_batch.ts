import { defineTool } from "eve/tools";
import { z } from "zod";
import {
  AVAILABLE_SCENARIOS,
  loadScenarioFixture,
  loadServiceCatalog,
  saveAnalysisResult,
} from "../lib/fixtures/load-scenario.js";
import { analyzeScenarioBundleWithPolicy } from "../lib/pipeline/analyze-scenario.js";
import { redactSensitiveText } from "../lib/policy/action-safety.js";
import { RawInputEventSchema } from "../lib/schemas/event.js";

export default defineTool({
  description:
    "Analyze a batch of alerts/signals deterministically (either by committed scenarioId or rawEvents). Normalizes, deduplicates, classifies chronic/transient noise, correlates incidents, and returns evidence-backed hypotheses and safe read-only diagnostics.",
  inputSchema: z.object({
    scenarioId: z
      .enum(AVAILABLE_SCENARIOS)
      .optional()
      .describe(
        "Committed synthetic scenario fixture ID (defaults to 01-tonights-nine-alerts if rawEvents omitted).",
      ),
    rawEvents: z
      .array(RawInputEventSchema)
      .max(100)
      .optional()
      .describe("Optional custom batch of raw events to analyze."),
    timezone: z.string().default("Asia/Kolkata"),
  }),
  async execute({ scenarioId, rawEvents, timezone }) {
    const catalog = await loadServiceCatalog();

    const bundle = rawEvents
      ? {
          scenarioId: "custom-batch",
          name: "Custom Alert Batch",
          description: "Ad-hoc alert batch submitted for triage.",
          synthetic: true as const,
          timezone,
          referenceDate: "2026-12-11",
          events: rawEvents as Record<string, unknown>[],
          maintenanceWindows: [],
          deployments: [],
          historicalPatterns: [],
          serviceCatalog: catalog,
        }
      : await loadScenarioFixture(scenarioId ?? "01-tonights-nine-alerts");

    const result = await analyzeScenarioBundleWithPolicy(bundle, { catalog });
    saveAnalysisResult(result);

    // Redact any accidental sensitive strings in serialized output
    const serialized = redactSensitiveText(JSON.stringify(result));
    return JSON.parse(serialized);
  },
});
