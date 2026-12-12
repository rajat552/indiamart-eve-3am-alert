export interface TelegramBrief {
  chatId: string;
  title: string;
  urgency: string;
  summary: string;
  checks: string[];
}

export function formatTelegramMessage(brief: TelegramBrief): string {
  const lines = [
    `*${brief.title}* (${brief.urgency})`,
    "",
    brief.summary,
    "",
    "*First checks:*",
    ...brief.checks.map((c, i) => `${i + 1}. ${c}`),
    "",
    "_Reply: ack | details | draft-update | hold_",
  ];
  return lines.join("\n");
}

export async function sendTelegramBrief(
  brief: TelegramBrief,
  botToken?: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; mode: "live" | "dry_run" }> {
  if (!botToken) {
    return { ok: true, mode: "dry_run" };
  }
  const res = await fetchImpl(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: brief.chatId,
      text: formatTelegramMessage(brief),
      parse_mode: "Markdown",
    }),
    signal: AbortSignal.timeout(3000),
  });
  return { ok: res.ok, mode: "live" };
}

import { transcribeVoiceNote } from "../lib/voice/transcribe.js";

export async function handleTelegramUpdate(update: {
  text?: string;
  voiceBytes?: Uint8Array;
  sttApiKey?: string;
}): Promise<{ command: string; transcript?: string }> {
  if (update.voiceBytes) {
    const res = await transcribeVoiceNote(update.voiceBytes, { apiKey: update.sttApiKey });
    return { command: "voice_followup", transcript: res.text };
  }
  const normalized = (update.text ?? "").trim().toLowerCase();
  if (["ack", "details", "draft-update", "hold"].includes(normalized)) {
    return { command: normalized };
  }
  return { command: "followup" };
}
