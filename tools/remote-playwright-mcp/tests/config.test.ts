import assert from "node:assert/strict";
import test from "node:test";

import { resolveMcpRuntimeConfig } from "../src/config";

test("defaults to unauthenticated diagnostic-only mode", () => {
  assert.deepEqual(resolveMcpRuntimeConfig({}), {
    ok: true,
    config: {
      authMode: "none",
      browserEnabled: false,
    },
  });
});

test("allows anonymous browser mode for controlled experiments", () => {
  assert.deepEqual(
    resolveMcpRuntimeConfig({
      REMOTE_BROWSER_AUTH_MODE: "none",
      REMOTE_BROWSER_ENABLED: "true",
    }),
    {
      ok: true,
      config: {
        authMode: "none",
        browserEnabled: true,
      },
    },
  );
});

test("allows bearer-authenticated browser mode", () => {
  assert.deepEqual(
    resolveMcpRuntimeConfig({
      REMOTE_BROWSER_AUTH_MODE: "bearer",
      REMOTE_BROWSER_ENABLED: "true",
    }),
    {
      ok: true,
      config: {
        authMode: "bearer",
        browserEnabled: true,
      },
    },
  );
});

test("allows Access-authenticated browser mode", () => {
  assert.deepEqual(
    resolveMcpRuntimeConfig({
      REMOTE_BROWSER_AUTH_MODE: "access",
      REMOTE_BROWSER_ENABLED: "true",
    }),
    {
      ok: true,
      config: {
        authMode: "access",
        browserEnabled: true,
      },
    },
  );
});

test("supports each authentication mode with diagnostics only", () => {
  for (const authMode of ["none", "bearer", "access"]) {
    assert.equal(
      resolveMcpRuntimeConfig({ REMOTE_BROWSER_AUTH_MODE: authMode }).ok,
      true,
    );
  }
});

test("rejects invalid configuration values", () => {
  assert.equal(
    resolveMcpRuntimeConfig({ REMOTE_BROWSER_AUTH_MODE: "token" }).ok,
    false,
  );
  assert.equal(
    resolveMcpRuntimeConfig({ REMOTE_BROWSER_ENABLED: "yes" }).ok,
    false,
  );
});
