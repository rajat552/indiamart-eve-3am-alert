import test from "node:test";
import assert from "node:assert/strict";
import { loadConfig } from "../../agent/lib/config.js";

test("loadConfig defaults to fixture mode without external secrets", () => {
  const cfg = loadConfig({});
  assert.equal(cfg.AGENT_MODE, "fixture");
  assert.equal(cfg.PORT, 3000);
  assert.equal(cfg.LOG_LEVEL, "info");
});

test("loadConfig requires WEBHOOK_SECRET in production mode", () => {
  assert.throws(() => loadConfig({ AGENT_MODE: "production" }), /WEBHOOK_SECRET/);

  const prod = loadConfig({
    AGENT_MODE: "production",
    WEBHOOK_SECRET: "super-secret-webhook-key-1234",
  });
  assert.equal(prod.AGENT_MODE, "production");
});
