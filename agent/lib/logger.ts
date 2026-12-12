export type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_RANK: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|authorization|api[-_]?key|webhook[-_]?secret)/i;

function redactString(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/\b\d{12,19}\b/g, "[REDACTED_NUMBER]");
}

export function redactLogValue(value: unknown, key?: string): unknown {
  if (key && SENSITIVE_KEY_PATTERN.test(key)) {
    return "[REDACTED]";
  }
  if (typeof value === "string") {
    return redactString(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactLogValue(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactLogValue(v, k);
    }
    return out;
  }
  return value;
}

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  incidentId?: string;
  correlationId?: string;
  context?: Record<string, unknown>;
}

export function createLogger(
  minLevel: LogLevel = "info",
  sink: (line: string) => void = (line) => console.log(line),
) {
  function emit(
    level: LogLevel,
    message: string,
    meta?: { incidentId?: string; correlationId?: string; context?: Record<string, unknown> },
  ) {
    if (LEVEL_RANK[level] < LEVEL_RANK[minLevel]) return;
    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message: redactString(message),
      ...(meta?.incidentId ? { incidentId: meta.incidentId } : {}),
      ...(meta?.correlationId ? { correlationId: meta.correlationId } : {}),
      ...(meta?.context
        ? { context: redactLogValue(meta.context) as Record<string, unknown> }
        : {}),
    };
    sink(JSON.stringify(entry));
  }

  return {
    debug: (msg: string, meta?: Parameters<typeof emit>[2]) => emit("debug", msg, meta),
    info: (msg: string, meta?: Parameters<typeof emit>[2]) => emit("info", msg, meta),
    warn: (msg: string, meta?: Parameters<typeof emit>[2]) => emit("warn", msg, meta),
    error: (msg: string, meta?: Parameters<typeof emit>[2]) => emit("error", msg, meta),
  };
}
