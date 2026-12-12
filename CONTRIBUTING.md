# Contributing to The 3 AM Alert

Thank you for your interest in contributing to **The 3 AM Alert**! This project is an evidence-grounded on-call incident-triage agent built on Vercel EVE, designed to help half-asleep engineers separate real customer-impacting incidents from infrastructure noise without risking unsafe production mutations.

## Table of Contents
- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Coding & Safety Standards](#coding--safety-standards)
- [Adding Adapters or Channels](#adding-adapters-or-channels)
- [Commit Message Convention](#commit-message-convention)
- [Pull Request Process](#pull-request-process)

## Code of Conduct
This project adheres to the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code.

## Getting Started
1. **Fork & Clone** the repository:
   ```sh
   git clone https://github.com/<your-username>/indiamart-eve-hackathon-problem-17-the-3am-alert.git
   cd indiamart-eve-hackathon-problem-17-the-3am-alert
   ```
2. **Node.js Version:** Use Node `24+` (or `26.x` per `.nvmrc`).
3. **Install Dependencies:**
   ```sh
   npm install --legacy-peer-deps
   ```
4. **Verify Baseline:**
   ```sh
   npm run typecheck
   npm run lint
   npm test
   npm run demo
   ```

## Development Workflow
- Create a descriptive branch from `main` (e.g., `feat/pagerduty-adapter`, `fix/dedup-window`).
- Run `npm test` and `npm run typecheck` locally as you work.
- All new features, adapters, and bug fixes must include unit or integration tests in `tests/unit/` or `tests/integration/`.
- Tests must run **100% offline** using mocked HTTP or fixture data—never make live network calls in `npm test`.

## Coding & Safety Standards
1. **Strict Read-Only / Human-Gated Boundary:** Never introduce tools or code paths that auto-execute production mutations (rollbacks, restarts, refunds, config edits, or customer broadcasts) without going through `evaluateActionSafety` and `ApprovalQueue`.
2. **Untrusted Input Isolation:** Treat all external alert payloads, emails, and Slack/Telegram messages as untrusted data. Pass them through `isolateUntrustedPayload` and Zod schemas.
3. **No Fabricated Telemetry:** If a metric or owner is unavailable, explicitly mark it `unavailable` or `unknown`.
4. **Formatting:** Prettier is enforced via Husky pre-commit hooks (`lint-staged`).

## Adding Adapters or Channels
See [docs/ADAPTERS.md](docs/ADAPTERS.md) for the full guide on implementing `AlertSourceAdapter`, `TelemetryAdapter`, or `ChangeContextAdapter`.

## Commit Message Convention
We follow [Conventional Commits](https://www.conventionalcommits.org/):
- `feat(scope): add new capability`
- `fix(scope): resolve bug`
- `docs(scope): update documentation`
- `test(scope): add or update tests`
- `chore(scope): tooling, dependencies, or maintenance`

## Pull Request Process
1. Ensure `npm run typecheck`, `npm run lint`, and `npm test` pass.
2. Fill out the PR template checklist completely.
3. Keep PRs focused and small; large changes should be discussed in an issue first.
