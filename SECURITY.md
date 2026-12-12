# Security Policy

## Supported Versions
| Version | Supported |
| :--- | :--- |
| `1.x` (`main`) | Yes |
| `< 1.0` | No |

## Reporting a Vulnerability
If you discover a security vulnerability in **The 3 AM Alert**, please **do not** open a public GitHub issue.

Instead, report it privately via **GitHub Security Advisories** on this repository. Please include:
- A clear description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof-of-concept
- Any suggested remediation

We will acknowledge receipt within **48 hours** and aim to provide a fix or mitigation plan within **7 days** for confirmed issues.

## Security Architecture & Safety Guarantees
Because this agent operates on live incident streams at 3 AM, it enforces defense-in-depth:

1. **Strict Non-Mutating Safety Boundary:**
   - `agent/lib/policy/action-safety.ts` and `agent/agent.ts` strictly **deny** destructive production actions (rollbacks, service restarts, config edits, refunds, payment retries, order replays).
   - External communications (customer broadcasts, escalations) require explicit human approval via `ApprovalQueue` and RBAC (`agent/lib/policy/rbac.ts`).
2. **Prompt-Injection Defense:**
   - All untrusted alert, email, Slack, and support payloads are isolated with `isolateUntrustedPayload` (`agent/lib/security/prompt-isolation.ts`).
   - Instructions embedded inside alert payloads are never executed.
3. **Webhook & API Hardening:**
   - PagerDuty v3 webhooks are verified with HMAC-SHA256 (`verifyPagerDutySignature`).
   - `WebhookGuard` (`agent/lib/security/webhook-guard.ts`) enforces payload size limits, timestamp replay windows, and per-IP rate limiting.
4. **PII & Secret Redaction:**
   - `createLogger` (`agent/lib/logger.ts`) and `recordAuditEvent` (`agent/lib/state/audit-store.ts`) automatically redact API keys, bearer tokens, emails, and card-like numbers.
   - Never commit `.env.local`, API tokens, or customer data.
