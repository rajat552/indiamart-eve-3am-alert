# 2–3 Minute Judge Demo Script

1. **Problem (15s):** At 3:18 AM, 9 mixed signals arrive across PagerDuty, Slack, email, and deploy bots.
2. **Start Demo Console (15s):**
   ```bash
   npx eve dev --no-ui
   ```
   Open `http://127.0.0.1:2000/eve/v1/incident-demo`.
3. **Show Tonight's 9-Alert Triage (45s):**
   - Point out `Payment & Checkout Degradation` (`P1_candidate`).
   - Show measured telemetry (`4.2s` p99, `71%` checkout) separated from Ravi's unverified `40+ customers` DM.
   - Show Gateway Maintenance (`moderate` confidence, not confirmed root cause) and `notification-service v2.14.0` deploy (`low` confidence, `Wake deployer: false`).
4. **Show Noise & Flap Handling (25s):**
   - Point out `Chronic noise: 1` (`db-replica-2` with expiry & reopen rules) and `Transient flaps: 1` (`order-service` 40s recovery).
5. **Show First Diagnostics & Safety (25s):**
   - Point out read-only payment/order reconciliation #1, `DRAFT — HUMAN REVIEW REQUIRED` support update, and zero autonomous production mutations.
6. **Show Counterfactuals (20s):**
   - Select `04: Chronic Disk Only` -> click **Analyze Scenario** -> renders `No Active Incident` with `chronic_known` metadata.
   - Run `npm test` in terminal to show all 19 deterministic & safety tests passing.
