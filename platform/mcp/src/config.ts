export interface McpRuntimeEnvironment {
  MCP_ENABLED?: string;
  BROWSER_ENABLED?: string;
  MCP_BROWSER_ENABLED?: string;
  MCP_BROWSER_TOOLS_ENABLED?: string;
  MCP_AUTH_MODE?: string;
}

export interface McpRuntimeConfig {
  enabled: boolean;
  browserEnabled: boolean;
  mcpBrowserToolsEnabled: boolean;
  authMode: "none" | "bearer" | "access";
}

export type McpRuntimeConfigResult =
  | { ok: true; config: McpRuntimeConfig }
  | { ok: false; reason: string };

export function resolveMcpRuntimeConfig(environment: McpRuntimeEnvironment): McpRuntimeConfigResult {
  const enabled = (environment.MCP_ENABLED ?? "false").trim().toLowerCase();
  const browser = (environment.BROWSER_ENABLED ?? environment.MCP_BROWSER_ENABLED ?? "false").trim().toLowerCase();
  const browserTools = (
    environment.MCP_BROWSER_TOOLS_ENABLED ?? environment.MCP_BROWSER_ENABLED ?? "false"
  ).trim().toLowerCase();
  const auth = (environment.MCP_AUTH_MODE ?? "bearer").trim().toLowerCase();

  if (!["true", "false"].includes(enabled)) return { ok: false, reason: "MCP_ENABLED must be true or false." };
  if (!["true", "false"].includes(browser)) return { ok: false, reason: "BROWSER_ENABLED must be true or false." };
  if (!["true", "false"].includes(browserTools)) {
    return { ok: false, reason: "MCP_BROWSER_TOOLS_ENABLED must be true or false." };
  }
  if (!["none", "bearer", "access"].includes(auth)) {
    return { ok: false, reason: "MCP_AUTH_MODE must be none, bearer or access." };
  }
  if (browserTools === "true" && enabled !== "true") {
    return { ok: false, reason: "MCP browser tools require MCP_ENABLED=true." };
  }
  if (browserTools === "true" && browser !== "true") {
    return { ok: false, reason: "MCP browser tools require BROWSER_ENABLED=true." };
  }

  return {
    ok: true,
    config: {
      enabled: enabled === "true",
      browserEnabled: browser === "true",
      mcpBrowserToolsEnabled: browserTools === "true",
      authMode: auth as McpRuntimeConfig["authMode"],
    },
  };
}
