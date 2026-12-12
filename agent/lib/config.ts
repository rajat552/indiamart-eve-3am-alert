import { z } from "zod";

export const RuntimeConfigSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    AGENT_MODE: z.enum(["fixture", "production"]).default("fixture"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    ADAPTER_TIMEOUT_MS: z.coerce.number().int().min(100).max(30000).default(3000),
    WEBHOOK_SECRET: z.string().min(16).optional(),
    REDIS_URL: z.string().url().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.AGENT_MODE === "production" && !data.WEBHOOK_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["WEBHOOK_SECRET"],
        message: "WEBHOOK_SECRET (min 16 chars) is required when AGENT_MODE=production",
      });
    }
  });

export type RuntimeConfig = z.infer<typeof RuntimeConfigSchema>;

export function loadConfig(env: Record<string, string | undefined> = process.env): RuntimeConfig {
  const parsed = RuntimeConfigSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join(".") || "env"}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid runtime configuration: ${issues}`);
  }
  return parsed.data;
}
