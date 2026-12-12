import { performance } from "node:perf_hooks";
import { InMemoryStateStore } from "../../agent/lib/state/store.js";
import { checkAndRecordDuplicate } from "../../agent/lib/state/persistent-dedup.js";

async function benchmarkBatch(size: number) {
  const store = new InMemoryStateStore();
  const start = performance.now();
  for (let i = 0; i < size; i++) {
    await checkAndRecordDuplicate(store, `fp-${i % Math.max(1, Math.floor(size / 2))}`);
  }
  const elapsedMs = performance.now() - start;
  await store.close();
  return { size, elapsedMs: Number(elapsedMs.toFixed(2)) };
}

async function main() {
  for (const size of [10, 100, 1000]) {
    const res = await benchmarkBatch(size);
    console.log(JSON.stringify(res));
  }
}

main();
