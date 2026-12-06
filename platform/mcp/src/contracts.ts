import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

export interface McpProviderContext {
  env: unknown;
  buildType: "preview" | "production";
  projects: readonly {
    id: string;
    title: string;
    summary: string;
    category: string;
    version: string;
    path: string;
  }[];
  capabilities: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
  projectServices: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
}

export interface McpToolProvider {
  id: string;
  register(server: McpServer, context: McpProviderContext): void | Promise<void>;
}
