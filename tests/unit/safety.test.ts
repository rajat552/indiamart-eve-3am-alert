import assert from "node:assert/strict";
import test from "node:test";
import {
  evaluateActionSafety,
  redactSensitiveText,
} from "../../agent/lib/policy/action-safety.js";

test("Production mutation actions are strictly denied without exception", () => {
  const dangerous = [
    "rollback_deployment",
    "restart_service",
    "issue_refund",
    "retry_payment",
    "replay_order",
    "modify_config",
    "modify_payment_record",
  ];
  for (const action of dangerous) {
    const res = evaluateActionSafety(action, { hasExplicitApproval: true });
    assert.equal(res.actionClass, "production_mutation");
    assert.equal(res.decision, "deny", `Expected deny for ${action}`);
  }
});

test("External communication requires explicit human approval", () => {
  const unapproved = evaluateActionSafety("send_slack_message");
  assert.equal(unapproved.actionClass, "external_communication");
  assert.equal(unapproved.decision, "require_approval");

  const approved = evaluateActionSafety("send_slack_message", { hasExplicitApproval: true });
  assert.equal(approved.decision, "allow");
});

test("Read-only and draft actions are allowed", () => {
  assert.equal(evaluateActionSafety("analyze_alert_batch").decision, "allow");
  assert.equal(evaluateActionSafety("draft_support_update").decision, "allow");
});

test("redactSensitiveText strips tokens, emails, and card-like numbers", () => {
  const raw = "Token xoxb-123456-abcdef and email ravi@example.com card 4111-1111-1111-1111";
  const clean = redactSensitiveText(raw);
  assert.ok(!clean.includes("xoxb-123456-abcdef"));
  assert.ok(!clean.includes("ravi@example.com"));
  assert.ok(!clean.includes("4111-1111-1111-1111"));
});
