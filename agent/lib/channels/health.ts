export interface HealthResponse {
  status: 200 | 503;
  body: {
    status: "ok" | "degraded";
    timestamp: string;
    checks?: Record<string, boolean>;
  };
}

export function getLiveness(): HealthResponse {
  return {
    status: 200,
    body: {
      status: "ok",
      timestamp: new Date().toISOString(),
    },
  };
}

export async function getReadiness(
  checks: Record<string, () => Promise<boolean> | boolean> = {},
): Promise<HealthResponse> {
  const results: Record<string, boolean> = {};
  let allHealthy = true;

  for (const [name, check] of Object.entries(checks)) {
    try {
      const ok = await check();
      results[name] = ok;
      if (!ok) allHealthy = false;
    } catch {
      results[name] = false;
      allHealthy = false;
    }
  }

  return {
    status: allHealthy ? 200 : 503,
    body: {
      status: allHealthy ? "ok" : "degraded",
      timestamp: new Date().toISOString(),
      checks: results,
    },
  };
}
