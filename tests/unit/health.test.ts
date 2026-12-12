import test from "node:test";
import assert from "node:assert/strict";
import { getLiveness, getReadiness } from "../../agent/lib/channels/health.js";

test("getLiveness returns 200 ok", () => {
  const res = getLiveness();
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "ok");
});

test("getReadiness returns 200 when all checks pass and 503 when any fails", async () => {
  const healthy = await getReadiness({ stateStore: () => true });
  assert.equal(healthy.status, 200);
  assert.equal(healthy.body.status, "ok");

  const degraded = await getReadiness({
    stateStore: () => true,
    eveRuntime: () => false,
  });
  assert.equal(degraded.status, 503);
  assert.equal(degraded.body.status, "degraded");
  assert.equal(degraded.body.checks?.eveRuntime, false);
});
