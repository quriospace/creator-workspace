import type { BrowserProviderEnvironment } from "./contracts.js";

export type BrowserProviderId = "cloudflare" | "self-hosted";

export function resolveBrowserProviderId(
  environment: BrowserProviderEnvironment,
  providerOverride?: string,
): BrowserProviderId {
  const selected = (providerOverride ?? environment.BROWSER_PROVIDER ?? "cloudflare").trim().toLowerCase();
  if (selected === "cloudflare" || selected === "self-hosted") return selected;
  throw new Error("BROWSER_PROVIDER must be cloudflare or self-hosted.");
}
