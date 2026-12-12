import {
  AVAILABLE_SCENARIOS,
  loadScenarioFixture,
  loadServiceCatalog,
} from "../agent/lib/fixtures/load-scenario.js";
import { analyzeScenarioBundleWithPolicy } from "../agent/lib/pipeline/analyze-scenario.js";

type ScenarioId = (typeof AVAILABLE_SCENARIOS)[number];

async function main() {
  const args = process.argv.slice(2);
  const rawJson = args.includes("--json");
  const scenarioArg = args.find((a) => !a.startsWith("--")) ?? "01-tonights-nine-alerts";

  if (!AVAILABLE_SCENARIOS.includes(scenarioArg as ScenarioId)) {
    console.error(`Invalid scenario: "${scenarioArg}"`);
    console.error(`Available scenarios:\n  - ${AVAILABLE_SCENARIOS.join("\n  - ")}`);
    process.exit(1);
  }

  const catalog = await loadServiceCatalog();
  const scenario = await loadScenarioFixture(scenarioArg as ScenarioId);
  const res = await analyzeScenarioBundleWithPolicy(scenario, { catalog });

  if (rawJson) {
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  const sep = "------------------------------------------------------------";
  console.log(`=== The 3 AM Alert — Triage Brief (${scenarioArg}) ===`);
  console.log(`Analysis ID: ${res.analysisId} | Timezone: ${res.timezone}`);
  console.log(sep);

  console.log("A. INCIDENT OVERVIEW");
  if (res.primaryIncident) {
    const p = res.primaryIncident;
    console.log(`  Title:    ${p.title}`);
    console.log(`  Priority: ${p.priorityCandidate} (${p.status})`);
    console.log(`  Services: ${p.affectedServices.join(", ") || "none"}`);
    console.log(
      `  Impact:   measured=${p.customerImpact.hasMeasuredImpact}, reported=${p.customerImpact.hasReportedImpact}`,
    );
  } else {
    console.log("  No active primary incident detected.");
  }
  if (res.secondaryIncidents.length > 0) {
    console.log(
      `  Secondary: ${res.secondaryIncidents.map((s) => `${s.title} (${s.priorityCandidate})`).join("; ")}`,
    );
  }

  console.log(sep);
  console.log("B. EVIDENCE");
  const evidence = res.primaryIncident?.evidence ?? [];
  if (evidence.length === 0) {
    console.log("  - No primary incident evidence.");
  } else {
    for (const ev of evidence.slice(0, 6)) {
      console.log(`  - [${ev.source}] ${ev.observation} (trust: ${ev.trust})`);
    }
  }

  console.log(sep);
  console.log("C. NOISE REDUCTION");
  console.log(`  Suppressed/Known Noise: ${res.knownNoise.length}`);
  console.log(`  Transient Flaps:        ${res.transientFlaps.length}`);

  console.log(sep);
  console.log("D. POLICY DECISIONS");
  if (res.sleepContractEvaluations.length === 0) {
    console.log("  Sleep Contracts: No active incidents evaluated.");
  } else {
    for (const sc of res.sleepContractEvaluations) {
      console.log(
        `  Sleep Contract [${sc.incidentId}]: suppressed=${sc.suppressed}${sc.reason ? ` (${sc.reason})` : ""}`,
      );
    }
  }
  if (res.recoveryEvaluations.length === 0) {
    console.log("  Verified Recovery: No services evaluated.");
  } else {
    for (const rec of res.recoveryEvaluations) {
      console.log(
        `  Verified Recovery [${rec.service}]: recovered=${rec.recovered} (streak=${rec.consecutiveHealthy})`,
      );
    }
  }

  console.log(sep);
  console.log("E. RECOMMENDED RESPONSE & SAFETY BOUNDARY");
  const actions = res.primaryIncident?.recommendedActions ?? [];
  if (actions.length === 0) {
    console.log("  - Continue passive monitoring; no immediate action required.");
  } else {
    for (const act of actions.slice(0, 3)) {
      console.log(`  ${act.order}. ${act.title}`);
    }
  }
  console.log(
    "  Safety: No production mutations executed. Destructive actions are denied; external updates require human approval.",
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
