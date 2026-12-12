import { defineEvalConfig } from "eve/evals";
import { consoleReporter } from "eve/evals/reporters";

export default defineEvalConfig({
  reporters: [consoleReporter()],
  timeoutMs: 60_000,
});
