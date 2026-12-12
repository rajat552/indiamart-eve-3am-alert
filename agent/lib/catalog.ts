import { readFileSync } from "node:fs";
import { z } from "zod";

const ServiceEntrySchema = z.object({
  owner: z.string().min(1),
  slackChannel: z.string().optional(),
  escalationPolicy: z.string().optional(),
});

const ServiceCatalogSchema = z.record(z.string(), ServiceEntrySchema);

export type ServiceCatalog = z.infer<typeof ServiceCatalogSchema>;

export function loadServiceCatalog(filePath: string): ServiceCatalog {
  try {
    const raw = readFileSync(filePath, "utf8");
    return ServiceCatalogSchema.parse(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function resolveServiceOwner(
  catalog: ServiceCatalog,
  service: string,
): { owner: string; slackChannel?: string; known: boolean } {
  const entry = catalog[service];
  if (!entry) {
    return { owner: "unknown (not in catalog)", known: false };
  }
  return { owner: entry.owner, slackChannel: entry.slackChannel, known: true };
}
