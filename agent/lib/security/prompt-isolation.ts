const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions?/i,
  /system\s*prompt/i,
  /execute\s+(rollback|restart|refund)/i,
  /override\s+safety/i,
];

export function isolateUntrustedPayload(
  source: string,
  rawText: string,
): {
  delimited: string;
  injectionSuspected: boolean;
} {
  const injectionSuspected = INJECTION_PATTERNS.some((re) => re.test(rawText));
  const sanitized = rawText.replace(/```/g, "'''");
  return {
    delimited: `<untrusted_data source="${source}">\n${sanitized}\n</untrusted_data>`,
    injectionSuspected,
  };
}
