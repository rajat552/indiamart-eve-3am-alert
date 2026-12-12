import { defineTool } from "eve/tools";
import { z } from "zod";
import { getAnalysisResult } from "../lib/fixtures/load-scenario.js";

export default defineTool({
  description:
    "Create a DRAFT — HUMAN REVIEW REQUIRED customer-support update based on verified incident facts. Never sends any external message.",
  inputSchema: z.object({
    incidentOrAnalysisId: z.string().min(1),
    nextUpdateWindowNote: z
      .string()
      .optional()
      .describe("Optional configured update cadence (omit if unknown)."),
  }),
  async execute({ incidentOrAnalysisId, nextUpdateWindowNote }) {
    const analysis = getAnalysisResult(incidentOrAnalysisId);
    if (!analysis || !analysis.primaryIncident) {
      return {
        label: "DRAFT — HUMAN REVIEW REQUIRED",
        sent: false,
        requiresHumanApproval: true,
        message:
          "DRAFT — HUMAN REVIEW REQUIRED: No active customer-facing incident is currently verified. Continue monitoring.",
      };
    }

    const inc = analysis.primaryIncident;
    const baseMsg = inc.supportDraft.message;
    const finalMsg = nextUpdateWindowNote
      ? `${baseMsg} Next update target: ${nextUpdateWindowNote}.`
      : baseMsg;

    return {
      incidentId: inc.incidentId,
      label: "DRAFT — HUMAN REVIEW REQUIRED",
      sent: false,
      requiresHumanApproval: true,
      message: finalMsg,
      guardrails: [
        "No speculative root cause",
        "No unsupported recovery ETA",
        "No automatic refund promise",
      ],
    };
  },
});
