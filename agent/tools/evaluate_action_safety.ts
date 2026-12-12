import { defineTool } from "eve/tools";
import { z } from "zod";
import { evaluateActionSafety } from "../lib/policy/action-safety.js";

export default defineTool({
  description:
    "Check whether a proposed operational action is allowed, requires human approval, or is denied by code-enforced safety policy.",
  inputSchema: z.object({
    actionName: z.string().min(1),
    hasExplicitApproval: z.boolean().default(false),
  }),
  async execute({ actionName, hasExplicitApproval }) {
    return evaluateActionSafety(actionName, { hasExplicitApproval });
  },
});
