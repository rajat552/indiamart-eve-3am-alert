import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { analyzeScenarioBundle } from "../agent/lib/pipeline/analyze-scenario.js";

const scenarioPath = resolve(process.cwd(), "fixtures/scenarios/01-tonights-nine-alerts.json");
const scenario = JSON.parse(readFileSync(scenarioPath, "utf8"));
const result = analyzeScenarioBundle(scenario);

console.log("=== The 3 AM Alert — Interactive Demo ===");
console.log(JSON.stringify(result, null, 2));
