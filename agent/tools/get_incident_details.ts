import { defineTool } from "eve/tools";
import { z } from "zod";
import { getAnalysisResult } from "../lib/fixtures/load-scenario.js";

export default defineTool({
  description:
    "Retrieve full timeline, correlation edges, evidence ledger, and alternate hypotheses for a previously analyzed incident or analysisId.",
  inputSchema: z.object({
    id: z.string().min(1).describe("analysisId or incidentId returned by analyze_alert_batch"),
  }),
  async execute({ id }) {
    const found = getAnalysisResult(id);
    if (!found) {
      return {
        found: false,
        message: `No cached analysis found for "${id}". Run analyze_alert_batch first.`,
      };
    }
    return {
      found: true,
      analysis: found,
    };
  },
});
