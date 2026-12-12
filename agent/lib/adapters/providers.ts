export type AdapterStatus =
  "fixture_mode" | "configured_readonly" | "not_configured" | "unavailable";

export interface ProviderAdapterHealth {
  provider: "pagerduty" | "slack" | "email" | "observability" | "deployments";
  mode: AdapterStatus;
  readOnly: true;
  message: string;
}

export function getAdapterHealth(
  provider: ProviderAdapterHealth["provider"],
): ProviderAdapterHealth {
  const envMap: Record<ProviderAdapterHealth["provider"], string> = {
    pagerduty: "PAGERDUTY_API_TOKEN",
    slack: "SLACK_BOT_TOKEN",
    email: "EMAIL_PROVIDER_API_TOKEN",
    observability: "OBSERVABILITY_API_TOKEN",
    deployments: "DEPLOYMENT_API_TOKEN",
  };

  const envName = envMap[provider];
  const configured = Boolean(process.env[envName]?.trim());

  if (!configured) {
    return {
      provider,
      mode: "fixture_mode",
      readOnly: true,
      message: `${envName} is not set; integration not configured, synthetic fixture mode remains active.`,
    };
  }

  return {
    provider,
    mode: "configured_readonly",
    readOnly: true,
    message: `${envName} detected; read-only adapter ready.`,
  };
}

export function listAllAdapterHealth(): ProviderAdapterHealth[] {
  return (["pagerduty", "slack", "email", "observability", "deployments"] as const).map(
    getAdapterHealth,
  );
}

export type AlertSeverity = "critical" | "warning" | "info" | "resolved";

export interface NormalizedAlertEvent {
  id: string;
  fingerprint: string;
  source: "pagerduty" | "alertmanager" | "datadog" | "opsgenie" | "slack" | "email" | "fixture";
  service: string;
  severity: AlertSeverity;
  title: string;
  summary: string;
  timestamp: string;
  confidence: "high" | "medium" | "low";
  metadata: Record<string, unknown>;
}

export interface AlertSourceAdapter<TPayload = unknown> {
  readonly source: NormalizedAlertEvent["source"];
  parse(payload: TPayload): NormalizedAlertEvent[];
}

export interface TelemetrySnapshot {
  service: string;
  status: "ok" | "unavailable";
  p99Ms?: number;
  errorRatePct?: number;
  checkoutSuccessPct?: number;
  baselineP99Ms?: number;
  baselineErrorRatePct?: number;
  measuredAt: string;
}

export interface TelemetryAdapter {
  fetchSnapshot(service: string): Promise<TelemetrySnapshot>;
}

export interface DeployEvent {
  service: string;
  version: string;
  author: string;
  deployedAt: string;
  url?: string;
}

export interface ChangeContextAdapter {
  fetchRecentDeploys(service: string, windowMinutes: number): Promise<DeployEvent[]>;
}
