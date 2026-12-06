import assert from "node:assert/strict";
import test from "node:test";

import { resolveMcpRuntimeConfig } from "../src/config.js";

test("MCP, browser capability and MCP browser tools have independent switches", () => {
  assert.deepEqual(resolveMcpRuntimeConfig({}), {
    ok: true,
    config: {
      enabled: false,
      browserEnabled: false,
      mcpBrowserToolsEnabled: false,
      authMode: "bearer",
    },
  });

  const browserOnly = resolveMcpRuntimeConfig({ BROWSER_ENABLED: "true" });
  assert.equal(browserOnly.ok && browserOnly.config.browserEnabled, true);

  const mcpOnly = resolveMcpRuntimeConfig({ MCP_ENABLED: "true" });
  assert.equal(mcpOnly.ok && mcpOnly.config.enabled, true);

  const bothCapabilities = resolveMcpRuntimeConfig({
    MCP_ENABLED: "true",
    BROWSER_ENABLED: "true",
  });
  assert.equal(bothCapabilities.ok && bothCapabilities.config.mcpBrowserToolsEnabled, false);

  const browserTools = resolveMcpRuntimeConfig({
    MCP_ENABLED: "true",
    BROWSER_ENABLED: "true",
    MCP_BROWSER_TOOLS_ENABLED: "true",
  });
  assert.equal(browserTools.ok && browserTools.config.mcpBrowserToolsEnabled, true);
});

test("legacy MCP_BROWSER_ENABLED remains a compatibility alias", () => {
  const result = resolveMcpRuntimeConfig({ MCP_ENABLED: "true", MCP_BROWSER_ENABLED: "true" });
  assert.equal(result.ok && result.config.browserEnabled, true);
  assert.equal(result.ok && result.config.mcpBrowserToolsEnabled, true);
});

test("browser REST capability can be enabled without the MCP transport", () => {
  const result = resolveMcpRuntimeConfig({ BROWSER_ENABLED: "true" });
  assert.equal(result.ok && result.config.browserEnabled, true);
  assert.equal(result.ok && result.config.enabled, false);
  assert.equal(result.ok && result.config.mcpBrowserToolsEnabled, false);
});

test("invalid values and missing MCP prerequisites are rejected", () => {
  assert.equal(resolveMcpRuntimeConfig({ BROWSER_ENABLED: "yes" }).ok, false);
  assert.equal(resolveMcpRuntimeConfig({ MCP_BROWSER_TOOLS_ENABLED: "true" }).ok, false);
  assert.equal(
    resolveMcpRuntimeConfig({ MCP_ENABLED: "true", MCP_BROWSER_TOOLS_ENABLED: "true" }).ok,
    false,
  );
});
