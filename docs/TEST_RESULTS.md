# Test & Verification Results

**Verified Date:** 2026-12-11 (Node.js `v24.24.0`, `eve@1.11.0`)

## Commands Executed

| Check | Command | Result | Notes |
|---|---|---|---|
| TypeScript | `npm run typecheck` (`tsc`) | PASS (exit 0) | 0 errors across `agent/**/*.ts` and `evals/**/*.ts`. |
| Unit & Integration Suite | `npm test` (`node --import tsx --test tests/unit/*.test.ts tests/integration/*.test.ts`) | PASS (19/19) | Covers all 8 fixture scenarios, disk anomaly escalation, repeated flaps, ambiguous timestamps, multi-incident separation, delayed support DM, prompt injection, and safety policy. |
| Production Build | `npm run build` (`eve build`) | PASS (exit 0) | Nitro server bundle built in `.output/`. |
| Live Channel & Browser UI | `npx eve dev --no-ui` + Chrome verification | PASS | `GET /eve/v1/incident-demo` and `POST /eve/v1/incident-demo/analyze` verified for Scenario 01 and Scenario 04. |
| EVE Model Evals | `npm run eval` (`eve eval`) | Not run live | Authored in `evals/*.eval.ts` and typechecked; live LLM eval execution requires EVE AI Gateway / provider credentials. |
