export interface SlackBriefPayload {
  channel: string;
  threadTs?: string;
  title: string;
  urgency: string;
  summary: string;
  checks: string[];
}

export function formatSlackBlocks(brief: SlackBriefPayload) {
  return {
    channel: brief.channel,
    ...(brief.threadTs ? { thread_ts: brief.threadTs } : {}),
    text: `${brief.title} (${brief.urgency})`,
    blocks: [
      {
        type: "header",
        text: { type: "plain_text", text: `${brief.title} — ${brief.urgency}` },
      },
      {
        type: "section",
        text: { type: "mrkdwn", text: brief.summary },
      },
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `*First checks:*\n${brief.checks.map((c, i) => `${i + 1}. ${c}`).join("\n")}`,
        },
      },
    ],
  };
}

export async function postSlackBrief(
  brief: SlackBriefPayload,
  botToken?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; ts?: string; mode: "live" | "dry_run" }> {
  if (!botToken) {
    return { ok: true, mode: "dry_run" };
  }
  const res = await fetchImpl("https://slack.com/api/chat.postMessage", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${botToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(formatSlackBlocks(brief)),
    signal: AbortSignal.timeout(3000),
  });
  const json = (await res.json()) as { ok?: boolean; ts?: string };
  return { ok: Boolean(json.ok), ts: json.ts, mode: "live" };
}

import { ApprovalQueue } from "../lib/policy/approval-queue.js";
import { isAuthorizedForAction, type OnCallRole } from "../lib/policy/rbac.js";

export function handleSlackInteraction(
  queue: ApprovalQueue,
  params: {
    approvalId: string;
    action: string;
    role: OnCallRole;
    decision: "approved" | "rejected" | "aborted";
  },
): { ok: boolean; status: string; reason?: string } {
  if (!isAuthorizedForAction(params.role, params.action)) {
    return { ok: false, status: "unauthorized", reason: "Role not permitted for this action" };
  }
  const resolved = queue.resolve(params.approvalId, params.decision);
  if (!resolved) {
    return { ok: false, status: "not_found", reason: "Approval request not found" };
  }
  return { ok: true, status: resolved.status };
}
