export type RuntimeExecutionContext = {
  waitUntil(promise: Promise<unknown>): void;
};

export type ProjectCatalogueEntry = {
  id: string;
  title: string;
  summary: string;
  category: string;
  version: string;
  path: string;
};

export type CapabilityServices = Readonly<Record<string, unknown>>;

export type ApiContext<Env = unknown> = {
  request: Request;
  env: Env;
  executionContext: RuntimeExecutionContext;
  capabilities: CapabilityServices;
  buildType: "preview" | "production";
  projects: readonly ProjectCatalogueEntry[];
};

export type CapabilityServiceContext<Env = unknown> = {
  env: Env;
  capabilities: CapabilityServices;
  buildType: "preview" | "production";
  projects: readonly ProjectCatalogueEntry[];
};

export type RuntimeToolContext<Env = unknown> = {
  env: Env;
  buildType: "preview" | "production";
  projects: readonly ProjectCatalogueEntry[];
  capabilities: ReadonlyMap<string, CapabilityServices>;
  projectServices: ReadonlyMap<string, CapabilityServices>;
};

export type RuntimeJsonSchemaProperty = {
  type: "string" | "integer" | "number" | "boolean" | "object" | "array";
  description?: string;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  properties?: Record<string, RuntimeJsonSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
};

export type RuntimeJsonSchema = {
  type: "object";
  properties?: Record<string, RuntimeJsonSchemaProperty>;
  required?: string[];
  additionalProperties?: boolean;
  description?: string;
};

export type RuntimeTool = {
  name: string;
  description: string;
  inputSchema: RuntimeJsonSchema;
  execute(input: Record<string, unknown>, context: RuntimeToolContext): Promise<unknown> | unknown;
};

export type RuntimeToolProvider = {
  id: string;
  tools: RuntimeTool[];
};

export type ApiHandler<Env = unknown> = (context: ApiContext<Env>) => Response | Promise<Response>;

export type ApiRoute<Env = unknown> = {
  method: string;
  path: string;
  handler: ApiHandler<Env>;
};

export type CapabilityModule<Env = unknown> = {
  kind: "capability";
  id: string;
  dependencies?: string[];
  createServices?: (context: CapabilityServiceContext<Env>) => unknown | Promise<unknown>;
  routes?: ApiRoute<Env>[];
  toolProvider?: RuntimeToolProvider;
};

export type BrowserBootstrapContext = { projectId: string; browser: { navigate(url: string): Promise<unknown>; click(selector: string): Promise<unknown>; fill(selector: string, value: string): Promise<unknown>; press(key: string): Promise<unknown>; waitFor(options: { selector?: string; text?: string; timeoutMs?: number }): Promise<unknown>; snapshot(): Promise<unknown> } };
export type BrowserBootstrap = { id: string; name: string; description: string; inputSchema: RuntimeJsonSchema; run(input: Record<string, unknown>, context: BrowserBootstrapContext): Promise<unknown> | unknown };

export type ProjectModule<Env = unknown> = {
  kind: "project";
  id: string;
  capabilities?: string[];
  routes?: ApiRoute<Env>[];
  toolProvider?: RuntimeToolProvider;
  browserBootstraps?: BrowserBootstrap[];
};

export type RuntimeModuleRegistry<Env = unknown> = {
  capabilityModules: CapabilityModule<Env>[];
  projectModules: ProjectModule<Env>[];
};

export type RuntimeEnvironment = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  [key: string]: unknown;
};
