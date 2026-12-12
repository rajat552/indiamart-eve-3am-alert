export interface PartnerStatusSummary {
  provider: string;
  indicator: "none" | "minor" | "major" | "critical" | "maintenance" | "unavailable";
  description: string;
  activeMaintenances: Array<{ name: string; status: string; scheduledFor?: string }>;
}

export async function fetchStatuspageSummary(
  provider: string,
  summaryUrl: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 3000,
): Promise<PartnerStatusSummary> {
  try {
    const res = await fetchImpl(summaryUrl, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) {
      return {
        provider,
        indicator: "unavailable",
        description: `Statuspage returned HTTP ${res.status}`,
        activeMaintenances: [],
      };
    }

    const json = (await res.json()) as {
      status?: { indicator?: PartnerStatusSummary["indicator"]; description?: string };
      scheduled_maintenances?: Array<{
        name?: string;
        status?: string;
        scheduled_for?: string;
      }>;
    };

    const activeMaintenances = (json.scheduled_maintenances ?? [])
      .filter((m) => m.status === "in_progress" || m.status === "scheduled")
      .map((m) => ({
        name: m.name ?? "Scheduled maintenance",
        status: m.status ?? "unknown",
        scheduledFor: m.scheduled_for,
      }));

    return {
      provider,
      indicator: activeMaintenances.some((m) => m.status === "in_progress")
        ? "maintenance"
        : (json.status?.indicator ?? "none"),
      description: json.status?.description ?? "All Systems Operational",
      activeMaintenances,
    };
  } catch {
    return {
      provider,
      indicator: "unavailable",
      description: "Statuspage unreachable",
      activeMaintenances: [],
    };
  }
}
