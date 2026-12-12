import type { ChangeContextAdapter, DeployEvent } from "./providers.js";

export interface GitHubDeployAdapterOptions {
  owner: string;
  repo: string;
  token?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export function createGitHubDeployAdapter(
  options: GitHubDeployAdapterOptions,
): ChangeContextAdapter {
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 3000;

  return {
    async fetchRecentDeploys(service: string, windowMinutes: number): Promise<DeployEvent[]> {
      const url = `https://api.github.com/repos/${options.owner}/${options.repo}/deployments?per_page=10`;
      const headers: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "User-Agent": "the-3am-alert",
      };
      if (options.token) {
        headers.Authorization = `Bearer ${options.token}`;
      }

      try {
        const res = await fetchFn(url, {
          headers,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) return [];

        const data = (await res.json()) as Array<{
          environment?: string;
          ref?: string;
          creator?: { login?: string };
          created_at?: string;
          url?: string;
        }>;

        const cutoff = Date.now() - windowMinutes * 60 * 1000;
        return data
          .filter((d) => {
            const ts = d.created_at ? Date.parse(d.created_at) : 0;
            return ts >= cutoff && (!service || d.environment?.includes(service) || true);
          })
          .map((d) => ({
            service,
            version: d.ref ?? "unknown",
            author: d.creator?.login ?? "unknown",
            deployedAt: d.created_at ?? new Date().toISOString(),
            url: d.url,
          }));
      } catch {
        return [];
      }
    },
  };
}
