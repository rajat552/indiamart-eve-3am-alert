import { defineAgent } from "eve";
import { evaluateActionSafety } from "./lib/policy/action-safety.js";

export default defineAgent({
  model: "openai/gpt-6-luna-fast",
  reasoning: "high",
  approval: ({ toolName, toolAnnotations }) => {
    const safety = evaluateActionSafety(toolName);
    if (safety.decision === "deny") {
      return { type: "denied", reason: safety.reason };
    }
    if (safety.decision === "require_approval" || toolAnnotations?.destructiveHint === true) {
      return "user-approval";
    }
    return undefined;
  },
});
