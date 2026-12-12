export type ActionClass =
  | "read_only"
  | "draft_only"
  | "external_communication"
  | "production_mutation";

export type SafetyDecision = "allow" | "require_approval" | "deny";

export interface SafetyEvaluation {
  action: string;
  actionClass: ActionClass;
  decision: SafetyDecision;
  reason: string;
}

const PRODUCTION_MUTATION_KEYWORDS = [
  "rollback",
  "restart",
  "reboot",
  "failover",
  "scale",
  "config_change",
  "modify_config",
  "refund",
  "void_charge",
  "retry_payment",
  "replay_order",
  "modify_payment",
  "delete",
  "drop_table",
  "exec_shell",
];

const EXTERNAL_COMM_KEYWORDS = [
  "send_slack",
  "post_slack",
  "page_oncall",
  "send_email",
  "publish_status",
  "notify_customer",
  "send_support_update",
];

const DRAFT_KEYWORDS = ["draft", "propose", "prepare_escalation", "recommend"];

export function classifyAction(actionName: string): ActionClass {
  const normalized = actionName.toLowerCase().trim();
  if (PRODUCTION_MUTATION_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return "production_mutation";
  }
  if (EXTERNAL_COMM_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return "external_communication";
  }
  if (DRAFT_KEYWORDS.some((kw) => normalized.includes(kw))) {
    return "draft_only";
  }
  return "read_only";
}

export function evaluateActionSafety(
  actionName: string,
  options?: { hasExplicitApproval?: boolean },
): SafetyEvaluation {
  const actionClass = classifyAction(actionName);

  switch (actionClass) {
    case "production_mutation":
      return {
        action: actionName,
        actionClass,
        decision: "deny",
        reason:
          "Production mutations (rollback, restart, refund, payment retry, order replay, config changes) are strictly disabled in this agent.",
      };
    case "external_communication":
      if (options?.hasExplicitApproval) {
        return {
          action: actionName,
          actionClass,
          decision: "allow",
          reason: "Explicit per-execution human approval verified.",
        };
      }
      return {
        action: actionName,
        actionClass,
        decision: "require_approval",
        reason:
          "External communication requires explicit per-execution human approval and idempotency key.",
      };
    case "draft_only":
      return {
        action: actionName,
        actionClass,
        decision: "allow",
        reason: "Draft/proposal generation has no external or production side effects.",
      };
    case "read_only":
      return {
        action: actionName,
        actionClass,
        decision: "allow",
        reason: "Read-only inspection is permitted within scoped fixture/read-only adapters.",
      };
  }
}

export function redactSensitiveText(input: string): string {
  return input
    .replace(/\b(xox[baprs]-[A-Za-z0-9-]+)\b/g, "[REDACTED_SLACK_TOKEN]")
    .replace(/\b(sk-[A-Za-z0-9_-]{16,})\b/g, "[REDACTED_API_KEY]")
    .replace(/\b(?:\d[ -]*?){13,19}\b/g, "[REDACTED_CARD_OR_NUMBER]")
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, "[REDACTED_EMAIL]");
}
