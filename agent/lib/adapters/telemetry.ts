import type { TelemetryAdapter, TelemetrySnapshot } from "./providers.js";

export interface PrometheusTelemetryOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function createPrometheusTelemetryAdapter(
  options: PrometheusTelemetryOptions,
): TelemetryAdapter {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 3000;

  async function queryScalar(promql: string): Promise<number | undefined> {
    const url = `${options.baseUrl.replace(/\/$/, "")}/api/v1/query?query=${encodeURIComponent(promql)}`;
    const res = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return undefined;
    const json = (await res.json()) as {
      data?: { result?: Array<{ value?: [number, string] }> };
    };
    const raw = json.data?.result?.[0]?.value?.[1];
    if (raw === undefined) return undefined;
    const num = Number(raw);
    return Number.isFinite(num) ? num : undefined;
  }

  return {
    async fetchSnapshot(service: string): Promise<TelemetrySnapshot> {
      const measuredAt = new Date().toISOString();
      try {
        const [p99Ms, baselineP99Ms] = await Promise.all([
          queryScalar(
            `histogram_quantile(0.99, rate(http_request_duration_ms_bucket{service="${service}"}[5m]))`,
          ),
          queryScalar(
            `histogram_quantile(0.99, rate(http_request_duration_ms_bucket{service="${service}"}[5m] offset 7d))`,
          ),
        ]);
        return {
          service,
          status: "ok",
          p99Ms,
          baselineP99Ms,
          measuredAt,
        };
      } catch {
        return {
          service,
          status: "unavailable",
          measuredAt,
        };
      }
    },
  };
}
