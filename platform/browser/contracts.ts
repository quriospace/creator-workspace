export type BrowserSessionState = {
  selectedPageIndex: number;
  tabOrder: string[];
};

export type BrowserSessionStatus = {
  status: "active" | "absent" | "expired";
  startedAt?: number | null;
};

export type BrowserOperationResult = {
  result: unknown;
  state: BrowserSessionState;
};

export interface BrowserExecutionProvider {
  readonly id: "cloudflare" | "self-hosted";
  create(sessionId: string): Promise<{ providerSessionId: string; startedAt: number }>;
  status(providerSessionId: string): Promise<BrowserSessionStatus>;
  close(providerSessionId: string): Promise<void>;
  execute(
    providerSessionId: string,
    operation: string,
    input: Record<string, unknown>,
    state: BrowserSessionState,
  ): Promise<BrowserOperationResult>;
}

export type BrowserProviderEnvironment = {
  BROWSER?: unknown;
  BROWSER_PROVIDER?: string;
  SELF_HOSTED_BROWSER_API_URL?: string;
  SELF_HOSTED_BROWSER_API_TOKEN?: string;
  SELF_HOSTED_BROWSER_API_AUTH_MODE?: string;
  BROWSER_MAX_SESSIONS?: string;
};
