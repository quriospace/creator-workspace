import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
export interface McpProviderContext {
 env: unknown;
 buildType: "preview" | "production";
 projects: readonly { id:string; title:string; summary:string; category:string; version:string; path:string }[];
 capabilities: ReadonlyMap<string,Readonly<Record<string,unknown>>>;
 projectServices: ReadonlyMap<string,Readonly<Record<string,unknown>>>;
}
export interface McpProviderSession {
 providerId: string;
 id: string;
 metadata?: Readonly<Record<string,unknown>>;
}
export interface McpProviderSessionAdapter {
 create(context:McpProviderContext):Promise<McpProviderSession>;
 get(context:McpProviderContext,sessionId:string):Promise<McpProviderSession|null>;
 close(context:McpProviderContext,sessionId:string):Promise<void>;
}
export interface McpToolProvider {
 id:string;
 sessions?: McpProviderSessionAdapter;
 register(server:McpServer,context:McpProviderContext):void|Promise<void>;
}
