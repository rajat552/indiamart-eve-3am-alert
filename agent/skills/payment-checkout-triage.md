---
description: Runbook for payment latency spikes, checkout conversion drops, gateway maintenance overlap, and charged-without-order reconciliation.
---

# Payment & Checkout Triage Runbook

1. **Quantify customer impact first:**
   - Separate measured metrics (`payments-api` p99 latency, `checkout-service` success rate) from human-reported symptoms ("40+ customers charged without orders").
   - Never treat an un-reconciled support count as confirmed financial loss.
2. **Reconcile read-only before any remediation:**
   - Compare payment gateway authorizations/captures, idempotency keys, and `order-service` created order IDs for the incident window.
   - Separate confirmed charged-without-order cases from pending/timed-out transactions.
3. **Evaluate gateway maintenance carefully:**
   - If a maintenance window overlaps the incident, label it a plausible contributor (`moderate` confidence), not confirmed root cause, until gateway timeout logs and API traces confirm it.
4. **Prohibited autonomous actions:**
   - Never auto-retry charges, replay orders, issue refunds, or roll back services.
