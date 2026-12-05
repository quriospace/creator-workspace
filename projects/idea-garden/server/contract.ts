export type ProjectApiContext = {
  request: Request;
  env: unknown;
  executionContext: { waitUntil(promise: Promise<unknown>): void };
  capabilities: Readonly<Record<string, unknown>>;
};

export type ProjectModule = {
  kind: "project";
  id: string;
  routes: Array<{
    method: string;
    path: string;
    handler: (context: ProjectApiContext) => Response | Promise<Response>;
  }>;
};
