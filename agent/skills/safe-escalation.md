---
description: Escalation routing and human-in-the-loop safety rules for on-call ownership and deployments.
---

# Safe Escalation Policy

1. Use verified service-ownership data when present; if individual owner is missing, recommend the appropriate on-call role and explicitly mark ownership `unknown`.
2. **Do not wake deployers on temporal coincidence alone:** a 23:00 deployment on `notification-service` is not sufficient evidence to wake `meghna.r` for a 03:08 payment/checkout incident.
3. All external notifications and paging actions require explicit human approval.
