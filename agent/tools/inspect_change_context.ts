import { defineTool } from "eve/tools";
import { z } from "zod";
import { listAllAdapterHealth } from "../lib/adapters/providers.js";
import {
  AVAILABLE_SCENARIOS,
  loadScenarioFixture,
  loadServiceCatalog,
} from "../lib/fixtures/load-scenario.js";

export default defineTool({
  description:
    "Read-only lookup of maintenance windows, recent deployments, synthetic service catalog, and live adapter health status.",
  inputSchema: z.object({
    scenarioId: z.enum(AVAILABLE_SCENARIOS).default("01-tonights-nine-alerts"),
  }),
  async execute({ scenarioId }) {
    const [bundle, catalog] = await Promise.all([
      loadScenarioFixture(scenarioId),
      loadServiceCatalog(),
    ]);

    return {
      scenarioId,
      maintenanceWindows: bundle.maintenanceWindows,
      deployments: bundle.deployments,
      serviceCatalog: catalog,
      adapterHealth: listAllAdapterHealth(),
    };
  },
});
