export type BrowserSessionStatus = { status: "active" | "absent"; startedAt?: number | null };
export interface BrowserExecutionProvider {
  readonly id: "cloudflare";
  create(): Promise<{ providerSessionId: string; startedAt: number; keepAliveMs: number }>;
  status(providerSessionId: string): Promise<BrowserSessionStatus>;
  close(providerSessionId: string): Promise<void>;
}
export type BrowserProviderEnvironment = { BROWSER?: unknown; BROWSER_KEEP_ALIVE_MS?: string };
type DurableStub = { fetch(request: Request): Promise<Response> };
type DurableNamespace = { getByName(name: string): DurableStub };
export type BrowserSessionEnvironment = BrowserProviderEnvironment & {
  BROWSER_SESSION_DO: DurableNamespace; BROWSER_SESSION_DIRECTORY: DurableNamespace;
  BROWSER_SESSION_API_ENABLED?: string; BROWSER_SESSION_API_TOKEN?: string;
};
