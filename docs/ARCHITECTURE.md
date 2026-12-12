# Architecture — The 3 AM Alert

## 1. Design Philosophy

Deterministic operations (parsing, schema validation, timezone normalization, fingerprinting, deduplication, chronic-pattern matching, correlation reason codes, priority inputs, and safety enforcement) live in pure TypeScript under `agent/lib/`. The EVE LLM handles synthesis, hypothesis comparison, uncertainty communication, and concise 3 AM phrasing grounded strictly in tool outputs.

## 2. Module Boundaries

- `agent/lib/schemas/`: Zod contracts for `CanonicalEvent`, `MaintenanceWindow`, `DeploymentRecord`, `HistoricalPattern`, `ServiceCatalog`, `Incident`, and `IncidentAnalysisResult`.
- `agent/lib/pipeline/`: Pure functions (`normalize-event.ts`, `deduplicate.ts`, `classify-noise.ts`, `correlate-events.ts`, `analyze-scenario.ts`) with zero network or LLM dependencies.
- `agent/lib/policy/`: `priority.ts` (configurable urgency policy) and `action-safety.ts` (allow/approval/deny + PII/token redaction).
- `agent/lib/adapters/`: Read-only provider health checks (`providers.ts`) that fall back cleanly to fixture mode when tokens are unset.
- `agent/tools/`: Thin EVE `defineTool` wrappers exposing the deterministic pipeline to the model.
- `agent/skills/`: 5 Markdown runbooks loaded on demand via `eve__skill`.
- `agent/channels/incident-webhook.ts`: Custom EVE HTTP channel serving the `/eve/v1/incident-demo` triage console and `/eve/v1/incident-demo/analyze` endpoint.
- `agent/hooks/audit.ts`: Redacted structured lifecycle audit logging.
- `agent/schedules/daily-summary.ts`: Read-only 10:00 IST daily morning review cron.

## Production Pipeline Flow

```mermaid
flowchart LR
  A["Webhooks (PD / AM / DD / OG)"] --> B["WebhookGuard & Prompt Isolation"]
  B --> C["Persistent Dedup & Sleep Contracts"]
  C --> D["Verified Recovery & Correlation"]
  D --> E["EVE Agent + Action Safety Gate"]
  E --> F["Slack / Telegram Brief + Approval Queue"]
```
