export interface McpRuntimeEnvironment {
  MCP_AUTH_MODE?: string;
  MCP_BROWSER_ENABLED?: string;
}

export interface McpRuntimeConfig {
  authMode: "none" | "bearer" | "access";
  browserEnabled: boolean;
}

export type McpRuntimeConfigResult =
  | { ok: true; config: McpRuntimeConfig }
  | { ok: false; reason: string };

export function resolveMcpRuntimeConfig(
  environment: McpRuntimeEnvironment,
): McpRuntimeConfigResult {
  const authMode = (environment.MCP_AUTH_MODE ?? "none").trim().toLowerCase();
  const browserValue = (environment.MCP_BROWSER_ENABLED ?? "false").trim().toLowerCase();

  if (authMode !== "none" && authMode !== "bearer" && authMode !== "access") {
    return { ok: false, reason: "MCP_AUTH_MODE must be 'none', 'bearer' or 'access'." };
  }

  if (browserValue !== "true" && browserValue !== "false") {
    return { ok: false, reason: "MCP_BROWSER_ENABLED must be 'true' or 'false'." };
  }

  return {
    ok: true,
    config: {
      authMode,
      browserEnabled: browserValue === "true",
    },
  };
}
