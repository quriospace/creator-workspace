import type {
  BrowserExecutionProvider,
  BrowserProviderEnvironment,
  BrowserSessionState,
  BrowserSessionStatus,
} from "../contracts.js";

export class SelfHostedBrowserProvider implements BrowserExecutionProvider {
  readonly id = "self-hosted" as const;

  constructor(private readonly environment: BrowserProviderEnvironment) {}

  private async request(path: string, init: RequestInit = {}): Promise<any> {
    const baseUrl = this.environment.SELF_HOSTED_BROWSER_API_URL?.replace(/\/+$/, "");
    const authMode = (this.environment.SELF_HOSTED_BROWSER_API_AUTH_MODE ?? "bearer").trim().toLowerCase();
    const token = this.environment.SELF_HOSTED_BROWSER_API_TOKEN;
    if (!baseUrl) throw new Error("Self-hosted provider requires SELF_HOSTED_BROWSER_API_URL.");
    if (authMode !== "bearer" && authMode !== "none") {
      throw new Error("SELF_HOSTED_BROWSER_API_AUTH_MODE must be bearer or none.");
    }
    if (authMode === "bearer" && !token) {
      throw new Error("Self-hosted provider bearer mode requires its API token.");
    }

    const url = new URL(baseUrl);
    const localDevelopment = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if ((url.protocol !== "https:" && !localDevelopment) ||
        url.username || url.password || url.search || url.hash) {
      throw new Error("Self-hosted browser API must be an HTTPS URL without embedded credentials or query parameters.");
    }

    const response = await fetch(baseUrl + path, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(35_000),
      headers: {
        ...(authMode === "bearer" ? { authorization: "Bearer " + token } : {}),
        "content-type": "application/json",
        ...init.headers,
      },
    });
    const value = await response.json().catch(() => ({})) as { error?: unknown };
    if (!response.ok) {
      const message = typeof value.error === "string"
        ? value.error
        : "Self-hosted browser provider returned HTTP " + response.status + ".";
      throw new Error(message);
    }
    return value;
  }

  async create(sessionId: string) {
    const value = await this.request("/sessions", {
      method: "POST",
      body: JSON.stringify({ sessionId }),
    });
    return {
      providerSessionId: value.providerSessionId ?? sessionId,
      startedAt: value.startedAt ?? Date.now(),
    };
  }

  async status(providerSessionId: string): Promise<BrowserSessionStatus> {
    try {
      return await this.request("/sessions/" + encodeURIComponent(providerSessionId));
    } catch (error) {
      if (error instanceof Error && /404|not found/i.test(error.message)) return { status: "absent" };
      throw error;
    }
  }

  async close(providerSessionId: string): Promise<void> {
    try {
      await this.request("/sessions/" + encodeURIComponent(providerSessionId), { method: "DELETE" });
    } catch (error) {
      // Closing an already expired provider session is idempotent.
      if (error instanceof Error && /404|not found/i.test(error.message)) return;
      throw error;
    }
  }

  async execute(
    providerSessionId: string,
    operation: string,
    input: Record<string, unknown>,
    state: BrowserSessionState,
  ) {
    return this.request("/sessions/" + encodeURIComponent(providerSessionId) + "/operations", {
      method: "POST",
      body: JSON.stringify({ operation, input, state }),
    });
  }
}
