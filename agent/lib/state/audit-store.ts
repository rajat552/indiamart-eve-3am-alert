import type { StateStore } from "./store.js";
import { redactLogValue } from "../logger.js";

export interface AuditRecord {
  timestamp: string;
  incidentId: string;
  toolName: string;
  decision: "allow" | "require_approval" | "deny";
  actor?: string;
  args?: Record<string, unknown>;
}

export async function recordAuditEvent(store: StateStore, record: AuditRecord): Promise<void> {
  const key = `audit:${record.incidentId}`;
  const existing = (await store.get<AuditRecord[]>(key)) ?? [];
  const sanitized: AuditRecord = {
    ...record,
    args: record.args ? (redactLogValue(record.args) as Record<string, unknown>) : undefined,
  };
  existing.push(sanitized);
  await store.set(key, existing, 30 * 24 * 60 * 60 * 1000);
}

export async function getAuditEvents(
  store: StateStore,
  incidentId: string,
): Promise<AuditRecord[]> {
  return (await store.get<AuditRecord[]>(`audit:${incidentId}`)) ?? [];
}
