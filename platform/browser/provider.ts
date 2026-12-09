import type { BrowserExecutionProvider, BrowserProviderEnvironment } from "./contracts.js";
import { CloudflareBrowserProvider } from "./providers/cloudflare.js";
export function createBrowserProvider(environment: BrowserProviderEnvironment): BrowserExecutionProvider {
  return new CloudflareBrowserProvider(environment);
}
