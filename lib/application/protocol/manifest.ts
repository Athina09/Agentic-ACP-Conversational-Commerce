import { buildBusinessProfile } from "@/lib/application/checkout/profile";

export type UcpManifest = ReturnType<typeof buildBusinessProfile>;

let cached: { origin: string; profile: UcpManifest } | null = null;

export function getUcpManifest(origin = "http://localhost:3000"): UcpManifest {
  if (cached?.origin === origin) return cached.profile;
  const profile = buildBusinessProfile(origin);
  cached = { origin, profile };
  return profile;
}

export function hasCapability(manifest: UcpManifest, capability: string) {
  const caps = manifest.ucp?.capabilities as Record<string, unknown> | undefined;
  return Array.isArray(caps?.[capability]) && (caps[capability] as unknown[]).length > 0;
}
