import { defineTool } from "eve/tools";
import { z } from "zod";
import { AVAILABLE_SCENARIOS, loadScenarioFixture } from "../lib/fixtures/load-scenario.js";

export default defineTool({
  description:
    "Check historical chronic alert patterns and reopen conditions for a service in a scenario fixture.",
  inputSchema: z.object({
    scenarioId: z.enum(AVAILABLE_SCENARIOS).default("01-tonights-nine-alerts"),
    service: z.string().optional(),
  }),
  async execute({ scenarioId, service }) {
    const bundle = await loadScenarioFixture(scenarioId);
    const patterns = service
      ? bundle.historicalPatterns.filter((p) => p.service === service)
      : bundle.historicalPatterns;

    return {
      scenarioId,
      patternsFound: patterns.length,
      patterns,
      note:
        patterns.length === 0
          ? "No historical chronic pattern recorded for this filter; treat alerts as active unless proven otherwise."
          : "Chronic patterns remain visible with expiry and reopen conditions; never permanently discard.",
    };
  },
});
