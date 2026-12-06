import type { BrowserExecutionProvider, BrowserProviderEnvironment } from "./contracts.js";
import { CloudflareBrowserProvider } from "./providers/cloudflare.js";
import { SelfHostedBrowserProvider } from "./providers/self-hosted.js";

export function createBrowserProvider(
  environment: BrowserProviderEnvironment,
  providerOverride?: string,
): BrowserExecutionProvider {
  const selected = (providerOverride ?? environment.BROWSER_PROVIDER ?? "cloudflare").trim().toLowerCase();

  if (selected === "cloudflare") return new CloudflareBrowserProvider(environment);
  if (selected === "self-hosted") return new SelfHostedBrowserProvider(environment);
  throw new Error("BROWSER_PROVIDER must be cloudflare or self-hosted.");
}
