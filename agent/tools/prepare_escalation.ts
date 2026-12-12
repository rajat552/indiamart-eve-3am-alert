import { defineTool } from "eve/tools";
import { z } from "zod";
import { getAnalysisResult } from "../lib/fixtures/load-scenario.js";

export default defineTool({
  description:
    "Prepare an escalation proposal using verified service ownership data. Never pages or notifies anyone automatically.",
  inputSchema: z.object({
    incidentOrAnalysisId: z.string().min(1),
  }),
  async execute({ incidentOrAnalysisId }) {
    const analysis = getAnalysisResult(incidentOrAnalysisId);
    if (!analysis || !analysis.primaryIncident) {
      return {
        prepared: false,
        paged: false,
        message: `No active primary incident found for "${incidentOrAnalysisId}".`,
      };
    }

    const inc = analysis.primaryIncident;
    return {
      prepared: true,
      paged: false,
      requiresHumanApproval: true,
      incidentId: inc.incidentId,
      priorityCandidate: inc.priorityCandidate,
      escalation: inc.escalation,
      note: "Escalation proposal only. Human must confirm on-call recipient and trigger paging.",
    };
  },
});
