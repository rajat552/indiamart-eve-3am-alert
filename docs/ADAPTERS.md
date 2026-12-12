# Adapter Authoring Guide

All alert, telemetry, and change-context adapters implement the contracts in `agent/lib/adapters/providers.ts`.

## Adding an Alert Source Adapter
1. Create `agent/lib/adapters/<provider>.ts`.
2. Validate incoming payloads with `zod`.
3. Implement `AlertSourceAdapter`:
```ts
import type { AlertSourceAdapter, NormalizedAlertEvent } from "./providers.js";

export const customAdapter: AlertSourceAdapter = {
  source: "pagerduty",
  parse(payload: unknown): NormalizedAlertEvent[] {
    return [];
  },
};
```
4. Add offline mocked-HTTP tests in `tests/integration/adapters.test.ts`.
