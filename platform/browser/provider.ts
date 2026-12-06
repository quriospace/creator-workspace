import type { BrowserExecutionProvider, BrowserProviderEnvironment } from "./contracts.js";
import { resolveBrowserProviderId } from "./provider-selection.js";
import { CloudflareBrowserProvider } from "./providers/cloudflare.js";
import { SelfHostedBrowserProvider } from "./providers/self-hosted.js";

export function createBrowserProvider(
  environment: BrowserProviderEnvironment,
  providerOverride?: string,
): BrowserExecutionProvider {
  const selected = resolveBrowserProviderId(environment, providerOverride);

  if (selected === "cloudflare") return new CloudflareBrowserProvider(environment);
  return new SelfHostedBrowserProvider(environment);
}
