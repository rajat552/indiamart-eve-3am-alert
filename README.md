<p align="center">
  <img src="assets/banner.svg" alt="The 3 AM Alert Banner" width="100%" />
</p>

<p align="center">
  <img src="https://img.shields.io/badge/CI-passing-22c55e?style=flat-square&logo=github" alt="CI" />
  <img src="https://img.shields.io/badge/License-MIT-3b82f6?style=flat-square" alt="License MIT" />
  <img src="https://img.shields.io/badge/TypeScript-7.x-2563eb?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 7.x" />
  <img src="https://img.shields.io/badge/Node-24%2B-16a34a?style=flat-square&logo=node.js&logoColor=white" alt="Node 24+" />
  <img src="https://img.shields.io/badge/Tests-46%20passed-22c55e?style=flat-square" alt="Tests 46 passed" />
</p>

> **At 3 AM, an on-call engineer shouldn't have to parse nine noisy alerts across PagerDuty, Slack, and email — or risk breaking production with an unverified rollback.**
> **The 3 AM Alert** correlates multi-source signals into a single, mobile-readable brief (~120–160 words), separates real customer-impacting incidents from chronic infrastructure noise, and enforces strict human-in-the-loop safety gates.

---

## Why This Exists

Alerting systems are tuned to never miss anything, so they fire too often. When a real payment outage hides behind nightly backup disk warnings, flapping health checks, and unrelated auto-deploys, on-call engineers lose critical minutes—or worse, guess at a rollback.

**The 3 AM Alert** is built around four non-negotiable principles:
1. **Customer symptoms outrank infrastructure noise** — Degraded checkout/payment metrics and support reports take priority over chronic disk warnings and transient flaps.
2. **Correlation is not causation** — Overlapping maintenance windows or recent deploys are surfaced as context with explicit confidence (`moderate`, `low`, `unknown`), never as confirmed root cause.
3. **Measured telemetry vs. human reports** — Quantitative metrics (`payments-api` p99, `checkout` success rate) are kept visibly separate from unverified human reports.
4. **Zero unapproved production mutations** — Rollbacks, service restarts, refunds, config edits, and customer broadcasts are strictly denied or gated behind human approval.

---

## Key Capabilities

### Multi-Source Alert Ingestion & Webhook Hardening
- Normalizes incoming webhooks from **PagerDuty v3** (with `X-PagerDuty-Signature` HMAC-SHA256 verification), **Prometheus Alertmanager**, **Datadog**, and **Opsgenie**.
- Protected by `WebhookGuard` (`agent/lib/security/webhook-guard.ts`) enforcing payload size limits, timestamp replay-window checks, and per-IP rate limiting.

### Noise Suppression & Verified Recovery
- **Sleep Contracts** (`agent/lib/policy/sleep-contracts.ts`): Time-bounded suppression rules for known chronic noise (e.g., nightly `db-replica-2` disk warnings), paired with hard safety ceilings that escalate immediately if a metric crosses a critical threshold.
- **Verified Recovery Loop** (`agent/lib/pipeline/verified-recovery.ts`): Refuses to close or downgrade a critical incident on a single healthy check, requiring sustained consecutive healthy checks before marking recovery.
- **Persistent Deduplication** (`agent/lib/state/persistent-dedup.ts`): Collapses duplicate and replayed alerts across sliding time windows backed by a pluggable `StateStore`.

### Deterministic Context Correlation
- **Read-Only Deploy History** (`agent/lib/adapters/deploy-history.ts`): Fetches recent GitHub deployments deterministically before LLM summarization.
- **Telemetry Baseline Comparison** (`agent/lib/adapters/telemetry.ts`): Queries Prometheus for `p99` latency against 7-day same-hour baselines, degrading gracefully to `unavailable` on timeout.
- **Partner Status Pages** (`agent/lib/adapters/statuspage.ts`): Polls Statuspage.io feeds for third-party payment gateways and SMS providers.
- **Dynamic Service Catalog** (`agent/lib/catalog.ts`): Resolves service owners and escalation channels, explicitly marking missing entries as `unknown`.

### Safety Gates, Prompt Isolation & RBAC
- **Action Safety Gate** (`agent/agent.ts`, `agent/lib/policy/action-safety.ts`): Denies destructive production actions and requires explicit human approval for external communications.
- **Interactive Approval & Instant Abort** (`agent/lib/policy/approval-queue.ts`): Supports `approved`, `rejected`, and instant `aborted` states with automatic TTL expiration.
- **Role-Based Access Control** (`agent/lib/policy/rbac.ts`): Restricts escalation, sleep-contract, and support-broadcast approvals to authorized on-call and lead roles.
- **Prompt-Injection Isolation** (`agent/lib/security/prompt-isolation.ts`): Delimits all untrusted alert, email, and chat payloads and flags embedded injection attempts.
- **Structured Logging & Audit Trail** (`agent/lib/logger.ts`, `agent/lib/state/audit-store.ts`): Emits JSON logs and persists tool/safety decisions with automatic PII and token redaction.

### Multi-Channel Delivery, Voice & Morning Review
- **Slack & Telegram** (`agent/channels/slack.ts`, `agent/channels/telegram.ts`): Delivers mobile-readable briefs, threaded follow-ups, and quick-reply actions (`ack | details | draft-update | hold`).
- **Voice-Note Follow-Ups** (`agent/lib/voice/transcribe.ts`): Transcribes audio notes for hands-free follow-up questions at 3 AM.
- **Localized Support Drafts** (`agent/lib/comms/localized-draft.ts`): Generates plain-language customer status drafts in English and Hinglish, always prefixed with `DRAFT — HUMAN REVIEW REQUIRED`.
- **Morning Summary & Draft Tuning PRs** (`agent/lib/review/morning-summary.ts`, `agent/lib/review/tuning-pr.ts`): Compiles overnight incident timelines and generates draft-only, dry-run validated alert-tuning PRs.

---

## Architecture

```mermaid
flowchart LR
  A["Webhooks (PD / AM / DD / OG)"] --> B["WebhookGuard & Prompt Isolation"]
  B --> C["Persistent Dedup & Sleep Contracts"]
  C --> D["Verified Recovery & Correlation"]
  D --> E["EVE Agent + Action Safety Gate"]
  E --> F["Slack / Telegram Brief + Approval Queue"]
```

### Repository Structure
- `agent/agent.ts` & `agent/instructions.md` — EVE agent definition, approval hook, and 120–160 word first-response contract.
- `agent/lib/pipeline/` — Event normalization, deduplication, noise classification, correlation, and verified recovery.
- `agent/lib/adapters/` — PagerDuty, Alertmanager, Datadog, Opsgenie, GitHub deploy history, Prometheus telemetry, and Statuspage.io adapters.
- `agent/lib/policy/` — Action safety policy, Sleep Contracts, Approval Queue, and RBAC.
- `agent/lib/state/` — Pluggable `StateStore`, persistent deduplication, incident timelines, and audit trail.
- `agent/channels/` — Slack, Telegram, webhook, and `/healthz` + `/readyz` endpoints.
- `tests/` & `evals/` — 46 offline unit/integration tests, latency benchmarks, and EVE evaluation suites.

---

## Supported Integrations

| Category | Providers / Surfaces | Mode |
| :--- | :--- | :--- |
| **Alert Sources** | PagerDuty v3, Prometheus Alertmanager, Datadog, Opsgenie | Webhook (read-only) |
| **Context & Telemetry** | GitHub Deployments, Prometheus, Statuspage.io, Service Catalog | Read-only |
| **Delivery Channels** | Slack (Block Kit + threads), Telegram, EVE Webhook | Outbound + Interactive |
| **Voice & Comms** | Whisper STT (`transcribeVoiceNote`), English & Hinglish drafts | Draft / Human-reviewed |

---

## Environment Variables

Only variable **names** are listed here (never commit secrets or `.env.local`):

| Variable | Purpose | Required |
| :--- | :--- | :--- |
| `AGENT_MODE` | `fixture` (default) or `production` | No |
| `PORT` | HTTP server port (default `3000`) | No |
| `LOG_LEVEL` | `debug`, `info`, `warn`, or `error` | No |
| `WEBHOOK_SECRET` | Webhook signing secret (min 16 chars) | `production` only |
| `REDIS_URL` | Redis connection URL for state store | No |
| `PAGERDUTY_API_TOKEN` | Read-only PagerDuty API token | No |
| `SLACK_BOT_TOKEN` | Slack Bot token for live briefs | No |
| `OBSERVABILITY_API_TOKEN` | Read-only metrics API token | No |
| `DEPLOYMENT_API_TOKEN` | Read-only GitHub/deploy API token | No |

---

## Documentation & Governance

- [Architecture](docs/ARCHITECTURE.md)
- [Production Deployment](docs/DEPLOYMENT.md)
- [Adapter Authoring Guide](docs/ADAPTERS.md)
- [Contributing](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security Policy](SECURITY.md) · [License (MIT)](LICENSE)

---

## Offline Demo & Execution Modes

### Interactive Offline Demo (No API Keys Required)
```sh
npm run demo                           # Flagship 9-alert scenario
npm run demo -- 04-chronic-disk-only   # Run any of the 8 scenarios
npm run demo -- --json                 # Raw JSON output
```
Available scenarios: `01-tonights-nine-alerts`, `02-payment-outage-no-maintenance`, `03-maintenance-no-customer-impact`, `04-chronic-disk-only`, `05-notification-deploy-sms-only`, `06-support-report-with-missing-metrics`, `07-conflicting-signals`, `08-duplicate-and-replayed-alerts`.

### Execution Modes
- **EVE Runtime (Primary):** `npm start` (`eve start`) / `npm run dev` (`eve dev`) — requires `AI_GATEWAY_API_KEY` for live LLM calls.
- **HTTP Webhook Server (Secondary):** `npm run start:server` (`tsx agent/server.ts`) — exposes `GET /healthz`, `GET /readyz`, and `POST /webhooks/{pagerduty,alertmanager,datadog,opsgenie}`. PagerDuty uses `X-PagerDuty-Signature` HMAC-SHA256; Alertmanager, Datadog, and Opsgenie use `Authorization: Bearer <WEBHOOK_SECRET>`.
- **Current Limitations:** `InMemoryStateStore` is the active default store (Redis persistence is not wired); Slack, Telegram, and Whisper run in `dry_run` / `stub` mode without live tokens.

---

## Reviewer & Evaluator Verification

| Check | Command | Status |
| :--- | :--- | :--- |
| TypeScript & Lint | `npm run typecheck && npm run lint` | 0 errors |
| Offline Unit & Integration Suite | `npm test` | 46 / 46 passed |
| 9-Alert 3 AM Scenario Replay | `npm run demo` | Runs offline (no API keys) |
| Dependency Security Audit | `npm audit --audit-level=high` | 0 vulnerabilities |
