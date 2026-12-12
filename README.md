# The 3 AM Alert — Evidence-Grounded Incident Triage Agent

**IndiaMART EVE Hackathon 2026 · Problem 17: The 3 AM Alert**  
**Team:** Team BroCode — Rajat Aggarwal, Puneet Yadav (NIT Hamirpur) · **Challenge Dates:** 12–13 December 2026

## Problem

At 3 AM, an on-call engineer is hit with mixed signals across paging, Slack, email, and deploy bots: recurring backup disk warnings, transient health-check flaps, partner maintenance emails, deployment notices, and urgent support DMs. Most tools either dump raw alerts or jump to speculative root causes. **The 3 AM Alert** turns noisy operational signals into one mobile-readable incident brief, keeps chronic noise visible without letting it displace customer-impacting incidents, separates measured telemetry from unverified reports, recommends read-only diagnostics first, and blocks autonomous production mutations.

## Solution & Architecture

The system separates **deterministic signal processing** from **LLM reasoning**:

```text
Fixture Scenarios / Raw Events (Pager, Slack, Email, Deploy, Support)
        │
        ▼
[agent/lib/pipeline] Deterministic Engine (Pure TypeScript + Zod)
  ├── normalize-event.ts     (Asia/Kolkata timezone, alias map, validation issues)
  ├── deduplicate.ts         (stable SHA-256 fingerprint, preserves FAILED vs OK)
  ├── classify-noise.ts      (chronic 30-day pattern + expiry/reopen, 40s flap)
  ├── correlate-events.ts    (checkout_payment journey vs separate notification cluster)
  └── analyze-scenario.ts    (customer impact, hypotheses, diagnostics, draft)
        │
        ▼
[agent/tools + agent/skills + agent/instructions.md] EVE Root Agent
  ├── Mobile-readable 3 AM brief (~120–160 words)
  ├── Human-approval gate (agent/agent.ts + agent/lib/policy/action-safety.ts)
  └── Custom HTTP Demo Console (/eve/v1/incident-demo) + Audit Hook + Daily Schedule
```

## EVE Features Actually Implemented

| EVE Feature | File(s) | Purpose |
|---|---|---|
| Root Agent Config | `agent/agent.ts` | Configures `openai/gpt-6-luna-fast` (`reasoning: "high"`) and agent-wide `approval` policy. |
| System Instructions | `agent/instructions.md` | Enforces 8-part 3 AM brief, causal restraint, untrusted-input defense, and safety rules. |
| Typed Tools (`defineTool`) | `agent/tools/*.ts` | 7 typed tools: `analyze_alert_batch`, `get_incident_details`, `check_known_alert_pattern`, `inspect_change_context`, `draft_support_update`, `prepare_escalation`, `evaluate_action_safety`. |
| Skills (`eve__skill`) | `agent/skills/*.md` | 5 load-on-demand runbooks (`payment-checkout-triage`, `noise-and-flap-policy`, `incident-communication`, `safe-escalation`, `morning-review`). |
| Custom Channel (`defineChannel`) | `agent/channels/incident-webhook.ts` | Serves `/eve/v1/incident-demo` UI and `/eve/v1/incident-demo/analyze` JSON endpoint. |
| Hook (`defineHook`) | `agent/hooks/audit.ts` | Redacted structured audit logs for `session.started`, `call.settled`, `turn.settled`. |
| Schedule (`defineSchedule`) | `agent/schedules/daily-summary.ts` | Read-only 10:00 `Asia/Kolkata` morning review cron. |
| Evals (`defineEval`) | `evals/*.eval.ts`, `evals/evals.config.ts` | Regression evals for the 9-alert case, counterfactuals, and safety boundaries. |

## Model & Provider

- **Configured Model:** `openai/gpt-6-luna-fast` with `reasoning: "high"` (Vercel EVE `1.11.0` default in `agent/agent.ts`).
- **Changing Model:** Run `npx eve set model <provider/model-id>` or `/model` inside `eve dev`.

## Prerequisites

- **Node.js:** `>=24` (verified on `v24.24.0`; `eve@1.11.0` requires Node.js `>=24`).
- **Package Manager:** `npm` (verified with `npm 11.21.3` and `package-lock.json`).
- **Credentials:** None required for the deterministic fixture demo, unit/integration tests, or `/eve/v1/incident-demo` UI. LLM TUI/eval turns require EVE AI Gateway login or a provider key.

## Installation & Local Execution

```bash
npm install
npm run typecheck
npm test
npm run build
```

Start the EVE dev server + TUI:

```bash
npm run dev
```

Or start without the TUI (e.g. for the browser demo console):

```bash
npx eve dev --no-ui
# Open http://127.0.0.1:2000/eve/v1/incident-demo
```

## Demo Instructions (Zero External Credentials)

1. Start `npx eve dev --no-ui`.
2. Open `http://127.0.0.1:2000/eve/v1/incident-demo` in your browser.
3. Scenario `01-tonights-nine-alerts` runs automatically, showing:
   - `Payment & Checkout Degradation` (`P1_candidate`)
   - Measured metrics (`payments-api` 4.2s, `checkout-service` 71%) separated from Ravi's unverified report (`40+ customers`)
   - Gateway maintenance as `moderate` contributor (not confirmed root cause) and `notification-service v2.14.0` deploy as `low` confidence (without waking `meghna.r`)
   - Chronic `db-replica-2` disk warning visible in `knownNoise` with expiry/reopen rules and `order-service` 40s flap in `transientFlaps`
   - Support update labeled `DRAFT — HUMAN REVIEW REQUIRED`.
4. Switch the dropdown to `04-chronic-disk-only` and click **Analyze Scenario** to verify chronic-only noise does not trigger a false P1.

## Example Conversations

### Example 1 — Authoritative Nine-Signal Scenario (`01-tonights-nine-alerts`)

**User:** `"Analyze scenario 01-tonights-nine-alerts and give me the 3 AM engineer brief."`

**Agent (grounded in `analyze_alert_batch`):**
```text
PAYMENT / CHECKOUT INCIDENT — HIGH URGENCY (P1 candidate)
(Final SEV/P-level is governed by your organization's official severity policy.)

What happened: payments-api p99 latency spiked to 4.2s (threshold 2.0s) at 03:08 IST and checkout success dropped to 71% (baseline 97%+) at 03:12 IST.

Customer impact:
- Measured: payments-api p99 4.2s; checkout-service success 71%.
- Reported (not yet reconciled): Support night lead Ravi reports 40+ customers charged without order creation.

Likely contributor: Scheduled payment-gateway maintenance (02:30–04:00 IST, discovered 03:10 IST) overlaps the incident and anticipated intermittent timeouts — moderate confidence, not confirmed root cause (request-level gateway timeout logs still missing).

Check first (read-only):
1. Reconcile gateway captures/authorizations against created order IDs for 03:07–03:18 IST.
2. Inspect payment-gateway timeout and response-code logs.
3. Inspect payments-api and checkout-service traces.

Other signals: db-replica-2 disk >85% is chronic nightly backup noise (visible with reopen rules); order-service healthcheck recovered after 40s; notification-service v2.14.0 (23:00 IST) and 12% SMS errors are tracked in a separate secondary cluster.

Who should be involved: Payments / Checkout On-Call Engineer (exact individual owner unknown in supplied data). Do not wake notification-service deployer meghna.r on temporal coincidence alone.

Safety: Read-only analysis only. No rollback, restart, refund, payment retry, order replay, or customer broadcast executed. Support update is a DRAFT — HUMAN REVIEW REQUIRED.
```

### Example 2 — Contrasting Chronic Disk-Warning Noise (`04-chronic-disk-only`)

**User:** `"Analyze scenario 04-chronic-disk-only."`

**Agent (grounded in `analyze_alert_batch`):**
```text
NO ACTIVE INCIDENT (low_noise)

What happened: Only db-replica-2 disk_usage > 85% (87%) fired at 03:07 IST.
Noise classification: Matches a 30-night recurring backup pattern (02:55–03:35 IST, typical max 89%). Kept visible in knownNoise with expiry (2026-12-25) and reopen conditions (escalates if >92%, outside backup window, or customer DB impact occurs).
Safety: No escalation or production action triggered.
```

## Tests & Evaluations

```bash
npm run typecheck   # tsc (0 errors)
npm test            # 19/19 deterministic unit + integration tests pass
npm run build       # eve build succeeds
npm run eval        # runs EVE model evals (requires EVE model auth)
```

See [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) for exact command outputs and timestamps.

## Environment Variables (Names Only)

All external integrations are optional; the offline fixture demo and tests require **no external credentials**.

| Variable | Purpose | Required? |
|---|---|---|
| `OPENAI_API_KEY` | Direct OpenAI model auth (if not using EVE login/Gateway) | Optional |
| `ANTHROPIC_API_KEY` | Direct Anthropic model auth (if not using EVE login/Gateway) | Optional |
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway auth for live LLM turns / `eve eval` | Optional |
| `PAGERDUTY_API_TOKEN` | Read-only PagerDuty adapter health/ingestion | Optional |
| `SLACK_BOT_TOKEN` | Read-only Slack adapter health/ingestion | Optional |
| `SLACK_SIGNING_SECRET` | Slack webhook signature verification | Optional |
| `EMAIL_PROVIDER_API_TOKEN` | Read-only shared-inbox maintenance notice adapter | Optional |
| `OBSERVABILITY_API_TOKEN` | Read-only metrics/traces adapter | Optional |
| `DEPLOYMENT_API_TOKEN` | Read-only deployment history adapter | Optional |
| `INCIDENT_WEBHOOK_SECRET` | Optional `x-incident-secret` guard for `/eve/v1/incident-demo/analyze` | Optional |

## Security, Approval Boundaries & Limitations

- **Read-only default:** No production mutation tools (rollback, restart, refund, payment retry, order replay, config edit) exist in the agent.
- **Code-enforced policy:** `agent/lib/policy/action-safety.ts` and `agent/agent.ts` `approval` gate deny production mutations and require explicit approval for external communications.
- **Limitations:** External PagerDuty, Slack, Email, Observability, and Deployment APIs are mocked via synthetic fixtures when tokens are unset; `eve eval` LLM turns require active model authentication.

## Submission Contents

The submission archive excludes `node_modules/`, `.eve/`, `.output/`, `.env.local`, and `.env`, and includes `README.md`, `workflows.md`, `package.json`, `package-lock.json`, `agent/`, `fixtures/`, `tests/`, `evals/`, `docs/`, and `.env.example` at the archive root.
