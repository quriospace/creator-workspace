import {
  acquire,
  connect,
  sessions,
  type BrowserWorker,
} from "@cloudflare/playwright";

import type {
  BrowserExecutionProvider,
  BrowserProviderEnvironment,
  BrowserSessionState,
  BrowserSessionStatus,
} from "../contracts.js";
import { executeBrowserOperation } from "../operations.js";

const KEEP_ALIVE_MS = 10 * 60 * 1_000;

export class CloudflareBrowserProvider implements BrowserExecutionProvider {
  readonly id = "cloudflare" as const;

  constructor(private readonly environment: BrowserProviderEnvironment) {}

  private binding(): BrowserWorker {
    if (!this.environment.BROWSER) throw new Error("Cloudflare Browser Run binding is not configured.");
    return this.environment.BROWSER as BrowserWorker;
  }

  async create(_sessionId: string) {
    const session = await acquire(this.binding(), { keep_alive: KEEP_ALIVE_MS });
    return { providerSessionId: session.sessionId, startedAt: Date.now() };
  }

  async status(providerSessionId: string): Promise<BrowserSessionStatus> {
    const active = await sessions(this.binding());
    const session = active.find((item) => item.sessionId === providerSessionId);
    return session
      ? { status: "active", startedAt: session.startTime ?? null }
      : { status: "absent" };
  }

  async close(providerSessionId: string): Promise<void> {
    const binding = this.binding() as unknown as {
      closeSession(id: string): Promise<{ status: "closing" | "closed" }>;
      getSession(id: string): Promise<unknown | null>;
    };
    const result = await binding.closeSession(providerSessionId);
    if (result.status !== "closing") return;

    for (let attempt = 0; attempt < 20; attempt += 1) {
      if (!(await binding.getSession(providerSessionId))) return;
      await new Promise<void>((resolve) => setTimeout(resolve, 250));
    }
    throw new Error("Browser Run session is still closing; retry cleanup before creating a replacement session.");
  }

  async execute(
    providerSessionId: string,
    operation: string,
    input: Record<string, unknown>,
    state: BrowserSessionState,
  ) {
    const browser = await (connect as any)(this.binding(), {
      sessionId: providerSessionId,
      persistent: true,
    });

    try {
      const context = browser.contexts()[0] ?? (await browser.newPage()).context();
      return await executeBrowserOperation(context, operation, input, state);
    } finally {
      await browser.close();
    }
  }
}
