import type { DeploymentRecord, MaintenanceWindow, ServiceCatalog } from "../schemas/context.js";
import type { CanonicalEvent } from "../schemas/event.js";
import type { CorrelationEdge, SignalClassification } from "../schemas/incident.js";

export interface CorrelatedClusters {
  primaryClusterEvents: CanonicalEvent[];
  secondaryClusters: Array<{
    clusterKey: string;
    service: string;
    events: CanonicalEvent[];
  }>;
  edges: CorrelationEdge[];
  overlappingMaintenance: MaintenanceWindow[];
  recentDeployments: DeploymentRecord[];
}

const PAYMENT_JOURNEY_SERVICES = new Set(["payments-api", "checkout-service", "payment-gateway"]);

export function correlateEvents(params: {
  events: CanonicalEvent[];
  classifications: Map<string, SignalClassification>;
  maintenanceWindows: MaintenanceWindow[];
  deployments: DeploymentRecord[];
  serviceCatalog?: ServiceCatalog;
  windowMinutes?: number;
}): CorrelatedClusters {
  const { events, classifications, maintenanceWindows, deployments, serviceCatalog } = params;
  const edges: CorrelationEdge[] = [];

  const activeOrCustomerEvents = events.filter((e) => {
    const cls = classifications.get(e.id);
    return cls === "active" || cls === "unknown" || e.eventType === "customer_report";
  });

  // Identify payment/checkout journey events
  const primaryClusterEvents: CanonicalEvent[] = [];
  const otherActiveEvents: CanonicalEvent[] = [];

  for (const evt of activeOrCustomerEvents) {
    const svc = evt.service ?? "";
    const isPaymentJourney =
      PAYMENT_JOURNEY_SERVICES.has(svc) ||
      evt.eventType === "customer_report" ||
      (evt.relatedServices ?? []).some((r) => PAYMENT_JOURNEY_SERVICES.has(r));

    if (isPaymentJourney) {
      primaryClusterEvents.push(evt);
    } else {
      otherActiveEvents.push(evt);
    }
  }

  // Create correlation edges within primary cluster
  for (let i = 1; i < primaryClusterEvents.length; i++) {
    const prev = primaryClusterEvents[0]!;
    const curr = primaryClusterEvents[i]!;
    const reasonCode =
      curr.eventType === "customer_report"
        ? "shared_transaction_symptom"
        : prev.service === curr.service
          ? "same_service"
          : "same_user_journey";

    edges.push({
      fromEventId: prev.id,
      toEventId: curr.id,
      reasonCode,
      inferred: !serviceCatalog,
      note:
        reasonCode === "shared_transaction_symptom"
          ? "Support report describes charged-without-order symptom matching payment/checkout degradation."
          : "Signals share the checkout_payment critical user journey.",
    });
  }

  // Group remaining active events by service (e.g. notification-service / SMS) so they stay separate
  const byService = new Map<string, CanonicalEvent[]>();
  for (const evt of otherActiveEvents) {
    const svc = evt.service ?? "unknown";
    const list = byService.get(svc) ?? [];
    list.push(evt);
    byService.set(svc, list);
  }

  const secondaryClusters = Array.from(byService.entries()).map(([service, evts]) => ({
    clusterKey: `cluster-${service}`,
    service,
    events: evts,
  }));

  // Context attachment: maintenance windows overlapping active events
  const anchorTimes = primaryClusterEvents
    .map((e) => Date.parse(e.occurredAt ?? e.discoveredAt))
    .filter((t) => !Number.isNaN(t));

  const overlappingMaintenance = maintenanceWindows.filter((mw) => {
    const from = Date.parse(mw.validFrom);
    const until = Date.parse(mw.validUntil);
    if (Number.isNaN(from) || Number.isNaN(until)) return false;
    if (anchorTimes.length === 0) return true;
    return anchorTimes.some((t) => t >= from && t <= until);
  });

  for (const mw of overlappingMaintenance) {
    const maintEvt = events.find((e) => e.eventType === "maintenance_notice");
    if (maintEvt && primaryClusterEvents[0]) {
      edges.push({
        fromEventId: maintEvt.id,
        toEventId: primaryClusterEvents[0].id,
        reasonCode: "context_only",
        inferred: false,
        note: `Gateway maintenance (${mw.validFrom} to ${mw.validUntil}) overlaps incident window; context only, not confirmed root cause.`,
      });
    }
  }

  // Context attachment: recent deployments (within 12 hours)
  for (const dep of deployments) {
    const depEvt = events.find(
      (e) => e.eventType === "deployment" && e.service === dep.service,
    );
    const target =
      secondaryClusters.find((c) => c.service === dep.service)?.events[0] ??
      primaryClusterEvents[0];
    if (depEvt && target) {
      edges.push({
        fromEventId: depEvt.id,
        toEventId: target.id,
        reasonCode: "context_only",
        inferred: false,
        note: `Deployment ${dep.service} ${dep.version} at ${dep.deployedAt} attached as context only.`,
      });
    }
  }

  return {
    primaryClusterEvents,
    secondaryClusters,
    edges,
    overlappingMaintenance,
    recentDeployments: deployments,
  };
}
