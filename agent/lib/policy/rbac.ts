export type OnCallRole = "oncall_engineer" | "engineering_lead" | "support_lead" | "observer";

const ACTION_PERMISSIONS: Record<string, OnCallRole[]> = {
  approve_escalation: ["oncall_engineer", "engineering_lead"],
  approve_sleep_contract: ["oncall_engineer", "engineering_lead"],
  approve_support_broadcast: ["engineering_lead", "support_lead"],
};

export function isAuthorizedForAction(role: OnCallRole, action: string): boolean {
  const allowed = ACTION_PERMISSIONS[action];
  if (!allowed) return false;
  return allowed.includes(role);
}
