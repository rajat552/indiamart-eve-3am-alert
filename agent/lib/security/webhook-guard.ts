export interface WebhookGuardOptions {
  maxBodyBytes?: number;
  replayWindowMs?: number;
  rateLimitMax?: number;
  rateLimitWindowMs?: number;
}

export interface WebhookGuardResult {
  allowed: boolean;
  status: 200 | 400 | 401 | 413 | 429;
  reason?: string;
}

export function createWebhookGuard(options: WebhookGuardOptions = {}) {
  const maxBodyBytes = options.maxBodyBytes ?? 256 * 1024;
  const replayWindowMs = options.replayWindowMs ?? 5 * 60 * 1000;
  const rateLimitMax = options.rateLimitMax ?? 60;
  const rateLimitWindowMs = options.rateLimitWindowMs ?? 60 * 1000;

  const hits = new Map<string, number[]>();

  return {
    check(params: {
      clientIp: string;
      rawBody: string;
      timestampHeader?: string;
      nowMs?: number;
    }): WebhookGuardResult {
      const now = params.nowMs ?? Date.now();

      if (Buffer.byteLength(params.rawBody, "utf8") > maxBodyBytes) {
        return { allowed: false, status: 413, reason: "Payload exceeds maximum size limit" };
      }

      if (params.timestampHeader) {
        const ts = Date.parse(params.timestampHeader);
        if (Number.isNaN(ts)) {
          return { allowed: false, status: 400, reason: "Invalid timestamp header" };
        }
        if (Math.abs(now - ts) > replayWindowMs) {
          return { allowed: false, status: 401, reason: "Request outside replay window" };
        }
      }

      const recent = (hits.get(params.clientIp) ?? []).filter((t) => now - t < rateLimitWindowMs);
      if (recent.length >= rateLimitMax) {
        hits.set(params.clientIp, recent);
        return { allowed: false, status: 429, reason: "Rate limit exceeded" };
      }
      recent.push(now);
      hits.set(params.clientIp, recent);

      return { allowed: true, status: 200 };
    },
  };
}
