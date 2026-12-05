export type ProjectRoute = { method: string; path: string; handler: (context: unknown) => Response | Promise<Response> };
export type ProjectModule = { kind: "project"; id: string; capabilities?: string[]; routes?: ProjectRoute[] };
