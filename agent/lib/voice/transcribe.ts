export interface TranscriptionResult {
  text: string;
  confidence: "high" | "medium" | "low";
  mode: "live" | "stub";
}

export async function transcribeVoiceNote(
  audioBytes: Uint8Array,
  options: { apiKey?: string; fetchImpl?: typeof fetch; mimeType?: string } = {},
): Promise<TranscriptionResult> {
  if (!options.apiKey) {
    return {
      text: "[Voice transcription unavailable: STT_API_KEY not configured]",
      confidence: "low",
      mode: "stub",
    };
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const form = new FormData();
  const copy = new Uint8Array(audioBytes);
  form.append("file", new Blob([copy], { type: options.mimeType ?? "audio/ogg" }), "voice.ogg");
  form.append("model", "whisper-1");

  try {
    const res = await fetchFn("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${options.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      return { text: "[Voice transcription failed]", confidence: "low", mode: "live" };
    }
    const json = (await res.json()) as { text?: string };
    return { text: json.text?.trim() ?? "", confidence: "high", mode: "live" };
  } catch {
    return { text: "[Voice transcription timed out]", confidence: "low", mode: "live" };
  }
}
