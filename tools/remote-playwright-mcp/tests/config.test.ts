import assert from "node:assert/strict";
import test from "node:test";

import { resolveMcpRuntimeConfig } from "../src/config";

test("defaults to unauthenticated diagnostic-only mode", () => {
  assert.deepEqual(resolveMcpRuntimeConfig({}), {
    ok: true,
    config: {
      authMode: "none",
      browserEnabled: false,
      allowedOrigins: [],
    },
  });
});

test("allows Access-protected browser mode for an account workers.dev domain", () => {
  assert.deepEqual(
    resolveMcpRuntimeConfig({
      MCP_AUTH_MODE: "access",
      MCP_BROWSER_ENABLED: "true",
      MCP_ALLOWED_WORKERS_DEV_DOMAIN: "dhairyagupta0103.workers.dev",
    }),
    {
      ok: true,
      config: {
        authMode: "access",
        browserEnabled: true,
        allowedOrigins: [
          "dhairyagupta0103.workers.dev",
          "*.dhairyagupta0103.workers.dev",
        ],
      },
    },
  );
});

test("rejects unauthenticated browser mode", () => {
  const result = resolveMcpRuntimeConfig({
    MCP_AUTH_MODE: "none",
    MCP_BROWSER_ENABLED: "true",
    MCP_ALLOWED_WORKERS_DEV_DOMAIN: "dhairyagupta0103.workers.dev",
  });
  assert.equal(result.ok, false);
});

test("rejects a broad workers.dev suffix", () => {
  const result = resolveMcpRuntimeConfig({
    MCP_AUTH_MODE: "access",
    MCP_BROWSER_ENABLED: "true",
    MCP_ALLOWED_WORKERS_DEV_DOMAIN: "workers.dev",
  });
  assert.equal(result.ok, false);
});

test("rejects invalid configuration values", () => {
  assert.equal(
    resolveMcpRuntimeConfig({ MCP_AUTH_MODE: "token" }).ok,
    false,
  );
  assert.equal(
    resolveMcpRuntimeConfig({ MCP_BROWSER_ENABLED: "yes" }).ok,
    false,
  );
});
