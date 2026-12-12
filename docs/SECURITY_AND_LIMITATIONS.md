# Security, Privacy, and Known Limitations

## Security & Approval Boundaries

1. **Untrusted Input Handling:** All alert messages, emails, and Slack DMs are treated as untrusted evidence data; embedded instructions (e.g., prompt injection) cannot invoke mutation tools.
2. **Code-Enforced Safety (`action-safety.ts` & `agent/agent.ts`):**
   - `production_mutation` actions (rollback, restart, refund, payment retry, order replay, config changes) are strictly `deny`.
   - `external_communication` actions require explicit per-execution human approval.
   - No mutation tools are registered in `agent/tools/`.
3. **Secret & PII Redaction:** `redactSensitiveText()` strips Slack tokens, API keys, email addresses, and card-like digit sequences from tool outputs and audit hook logs.
4. **Optional Webhook Secret:** `POST /eve/v1/incident-demo/analyze` enforces `x-incident-secret` (timing-safe comparison) when `INCIDENT_WEBHOOK_SECRET` is set and caps payloads at 64 KB.

## Known Limitations

- **Fixture Mode by Default:** PagerDuty, Slack, Email, Observability, and Deployment integrations run against synthetic fixtures in `fixtures/` when API tokens are not configured.
- **EVE Model Evals:** `evals/*.eval.ts` are typechecked and ready for `eve eval`, but live LLM grading was not executed without an active AI Gateway / provider session.
- **No Production Write Capabilities:** By design, engineers must execute approved remediations and customer broadcasts manually.
