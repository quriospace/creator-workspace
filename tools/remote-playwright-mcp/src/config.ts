export interface McpRuntimeEnvironment {
  MCP_AUTH_MODE?: string;
  MCP_BROWSER_ENABLED?: string;
  MCP_ALLOWED_WORKERS_DEV_DOMAIN?: string;
}

export interface McpRuntimeConfig {
  authMode: "none" | "access";
  browserEnabled: boolean;
  allowedOrigins: string[];
}

export type McpRuntimeConfigResult =
  | { ok: true; config: McpRuntimeConfig }
  | { ok: false; reason: string };

function normalizeWorkersDevDomain(value: string | undefined): string | null {
  const domain = value?.trim().toLowerCase().replace(/\.$/, "");
  if (!domain || domain === "workers.dev" || !domain.endsWith(".workers.dev")) {
    return null;
  }

  const labels = domain.split(".");
  if (
    labels.length < 3 ||
    labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))
  ) {
    return null;
  }

  return domain;
}

export function resolveMcpRuntimeConfig(
  environment: McpRuntimeEnvironment,
): McpRuntimeConfigResult {
  const authMode = (environment.MCP_AUTH_MODE ?? "none").trim().toLowerCase();
  const browserValue = (environment.MCP_BROWSER_ENABLED ?? "false").trim().toLowerCase();

  if (authMode !== "none" && authMode !== "access") {
    return { ok: false, reason: "MCP_AUTH_MODE must be 'none' or 'access'." };
  }

  if (browserValue !== "true" && browserValue !== "false") {
    return { ok: false, reason: "MCP_BROWSER_ENABLED must be 'true' or 'false'." };
  }

  const browserEnabled = browserValue === "true";
  if (!browserEnabled) {
    return { ok: true, config: { authMode, browserEnabled, allowedOrigins: [] } };
  }

  if (authMode !== "access") {
    return {
      ok: false,
      reason: "Browser tools require MCP_AUTH_MODE=access.",
    };
  }

  const domain = normalizeWorkersDevDomain(
    environment.MCP_ALLOWED_WORKERS_DEV_DOMAIN,
  );
  if (!domain) {
    return {
      ok: false,
      reason:
        "Browser tools require MCP_ALLOWED_WORKERS_DEV_DOMAIN to be a valid account-specific workers.dev domain.",
    };
  }

  return {
    ok: true,
    config: {
      authMode,
      browserEnabled,
      // Cloudflare's Playwright MCP request interceptor accepts host patterns.
      // Include the account root and its Worker subdomains.
      allowedOrigins: [domain, `*.${domain}`],
    },
  };
}
