import test from "node:test";
import assert from "node:assert/strict";
import { createLogger } from "../../agent/lib/logger.js";

test("createLogger emits structured JSON and redacts sensitive fields", () => {
  const lines: string[] = [];
  const log = createLogger("info", (line) => lines.push(line));

  log.debug("ignored debug message");
  log.info("triage started for ravi@example.com", {
    incidentId: "inc-307",
    context: { apiKey: "secret-123", token: "abc", note: "Bearer xyz123" },
  });

  assert.equal(lines.length, 1);
  const parsed = JSON.parse(lines[0]);
  assert.equal(parsed.level, "info");
  assert.equal(parsed.incidentId, "inc-307");
  assert.match(parsed.message, /\[REDACTED_EMAIL\]/);
  assert.equal(parsed.context.apiKey, "[REDACTED]");
  assert.equal(parsed.context.token, "[REDACTED]");
  assert.equal(parsed.context.note, "Bearer [REDACTED]");
});
