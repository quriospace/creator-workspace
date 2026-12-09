import { acquire, sessions, type BrowserWorker } from "@cloudflare/playwright";
import type { BrowserExecutionProvider, BrowserProviderEnvironment, BrowserSessionStatus } from "../contracts.js";
const DEFAULT_KEEP_ALIVE_MS = 600_000;
const MAX_KEEP_ALIVE_MS = 600_000;
export class CloudflareBrowserProvider implements BrowserExecutionProvider {
  readonly id = "cloudflare" as const;
  constructor(private readonly environment: BrowserProviderEnvironment) {}
  private binding(): BrowserWorker {
    if (!this.environment.BROWSER) throw new Error("Cloudflare Browser Run binding is not configured.");
    return this.environment.BROWSER as BrowserWorker;
  }
  private keepAliveMs(): number {
    const configured = this.environment.BROWSER_KEEP_ALIVE_MS;
    if (configured === undefined) return DEFAULT_KEEP_ALIVE_MS;
    const value = Number(configured);
    if (!Number.isInteger(value) || value < 30_000 || value > MAX_KEEP_ALIVE_MS) {
      throw new Error("BROWSER_KEEP_ALIVE_MS must be an integer between 30000 and 600000.");
    }
    return value;
  }
  async create() {
    const keepAliveMs = this.keepAliveMs();
    const session = await acquire(this.binding(), { keep_alive: keepAliveMs });
    if (!session?.sessionId) throw new Error("Cloudflare Browser Run did not return a provider session ID.");
    return { providerSessionId: session.sessionId, startedAt: Date.now(), keepAliveMs };
  }
  async status(providerSessionId: string): Promise<BrowserSessionStatus> {
    const active = await sessions(this.binding());
    const session = active.find((item) => item.sessionId === providerSessionId);
    return session ? { status: "active", startedAt: session.startTime ?? null } : { status: "absent" };
  }
  async close(providerSessionId: string): Promise<void> {
    const binding = this.binding() as unknown as {
      closeSession(id: string): Promise<{ status: "closing" | "closed" }>;
      getSession(id: string): Promise<unknown | null>;
    };
    await binding.closeSession(providerSessionId);
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (!(await binding.getSession(providerSessionId))) return;
      await new Promise<void>((resolve) => setTimeout(resolve, 250));
    }
    throw new Error("Browser Run session is still present after close; refusing to report it closed.");
  }
}
