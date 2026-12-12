# Technical Notes

- **EVE Version:** `eve@1.11.0`
- **Node.js Version:** `v24.24.0` (required: `>=24`)
- **npm Version:** `11.21.3`
- **TypeScript:** `7.0.2`
- **Zod:** `4.6.7`
- **AI SDK:** `ai@^7.0.172`
- **Configured Model:** `openai/gpt-6-luna-fast` (`reasoning: "high"`) — verified EVE `1.11.0` scaffold default.
- **Verified EVE APIs (`node_modules/eve/docs/`):**
  - `defineAgent` (`eve`)
  - `defineTool` (`eve/tools`)
  - `defineChannel`, `GET`, `POST` (`eve/channels`)
  - `defineHook` (`eve/hooks`), `call` (`eve/events`)
  - `defineSchedule` (`eve/schedules`)
  - `defineEval`, `defineEvalConfig` (`eve/evals`), `includes` (`eve/evals/expect`), `consoleReporter` (`eve/evals/reporters`)
