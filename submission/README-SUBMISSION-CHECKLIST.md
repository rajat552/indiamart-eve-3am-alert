# Submission Checklist — Team BroCode (Problem 17: The 3 AM Alert)

**Project correctness**
- [x] Existing project inspected.
- [x] Actual EVE implementation verified (`eve@1.11.0`).
- [x] Original nine-signal scenario executed (`01-tonights-nine-alerts`).
- [x] Incident reasoning reviewed (customer impact, causal restraint, chronic noise, transient flap, separate SMS cluster).
- [x] Production safety verified (`action-safety.ts` + `agent.ts` approval gate; zero mutation tools).

**Testing**
- [x] Dependency installation checked (`npm install` in clean extraction).
- [x] Static checks passed (`npm run typecheck` / `tsc`, 0 errors).
- [x] Unit tests passed (`tests/unit/*.test.ts`).
- [x] Integration tests passed (`tests/integration/*.test.ts`, 19/19 total).
- [ ] EVE evaluations passed live (`evals/*.eval.ts` authored and typechecked; live `eve eval` requires model provider credentials).
- [x] Runtime test passed (`npx eve dev --no-ui` + `npm run build`).
- [x] End-to-end demonstration executed (`/eve/v1/incident-demo` verified in Chrome for Scenario 01, Scenario 04, and custom `rawEvents`).

**README**
- [x] Project functionality explained.
- [x] Actual EVE features and reasons documented.
- [x] Installation instructions verified.
- [x] Run instructions verified.
- [x] Environment-variable names listed.
- [x] No environment-variable values exposed.
- [x] One or two real example conversations included.
- [x] Limitations documented.

**ZIP**
- [x] Complete project included (`63` entries).
- [x] README at archive root.
- [x] `node_modules/` excluded.
- [x] `.eve/` excluded.
- [x] `.output/` excluded.
- [x] `.env.local` excluded.
- [x] Actual secrets excluded.
- [x] Archive structure inspected.
- [x] Fresh extraction tested (`npm install`, `npm run typecheck`, `npm test` all exited `0`).

**Final**
- [x] Correct archive name (`Team-BroCode-IndiaMART-EVE-Problem-17-The-3AM-Alert.zip`).
- [x] Correct submission directory (`submission/`).
- [x] Audit report generated (`submission/SUBMISSION-AUDIT.md`).
- [x] No false implementation or testing claims.
