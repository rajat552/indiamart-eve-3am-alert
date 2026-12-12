---
description: Policy for handling chronic recurring alerts (like nightly backup disk warnings) and transient health-check flaps.
---

# Chronic Noise & Transient Flap Policy

1. **Chronic recurring alerts (e.g., `db-replica-2` disk > 85% at 03:00 IST):**
   - Keep visible in the timeline and `knownNoise` list; never permanently delete.
   - Attach expiry/review date and explicit reopen conditions (materially higher usage, outside backup window, persists past window, or dependent service degrades).
2. **Transient health-check flaps (e.g., `order-service` FAILED -> OK in 40s):**
   - Preserve both `firing` and `recovered` events in the timeline.
   - Treat as low priority unless it repeats or order persistence traces fail.
