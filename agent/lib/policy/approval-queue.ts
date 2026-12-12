export type ApprovalStatus = "pending" | "approved" | "rejected" | "aborted" | "expired";

export interface PendingApproval {
  id: string;
  incidentId: string;
  action: string;
  requestedBy: string;
  status: ApprovalStatus;
  expiresAt: number;
}

export class ApprovalQueue {
  private readonly items = new Map<string, PendingApproval>();

  request(
    id: string,
    incidentId: string,
    action: string,
    requestedBy: string,
    ttlMs = 300_000,
  ): PendingApproval {
    const item: PendingApproval = {
      id,
      incidentId,
      action,
      requestedBy,
      status: "pending",
      expiresAt: Date.now() + ttlMs,
    };
    this.items.set(id, item);
    return item;
  }

  resolve(id: string, decision: "approved" | "rejected" | "aborted"): PendingApproval | null {
    const item = this.items.get(id);
    if (!item) return null;
    if (Date.now() > item.expiresAt && item.status === "pending") {
      item.status = "expired";
      return item;
    }
    if (item.status === "pending") {
      item.status = decision;
    }
    return item;
  }

  get(id: string): PendingApproval | undefined {
    return this.items.get(id);
  }
}
