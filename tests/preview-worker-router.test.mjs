import assert from "node:assert/strict";
import test from "node:test";
import { createPreviewWorker } from "../src/preview-worker-router.mjs";

function fixture({ enabled = true, browser = true } = {}) {
  const calls = [];
  const worker = { fetch: async request => { calls.push("worker:" + new URL(request.url).pathname); return new Response("app"); } };
  const oauthProviderFactory = origin => ({
    fetch: async request => { calls.push("oauth:" + origin + new URL(request.url).pathname); return new Response("oauth"); }
  });
  return {
    calls,
    app: createPreviewWorker({ worker, oauthProviderFactory, logger: { log() {}, error() {} } }),
    env: { MCP_ENABLED: enabled ? "true" : "false", BROWSER: browser ? {} : undefined }
  };
}

test("both MCP transports and OAuth discovery are routed through the OAuth provider", async () => {
  const { app, env, calls } = fixture();
  for (const path of ["/mcp", "/mcp/session", "/sse", "/sse/message", "/_oauth/authorize", "/_oauth/token", "/.well-known/oauth-protected-resource"]) {
    const response = await app.fetch(new Request("https://preview.example" + path), env, {});
    assert.equal(await response.text(), "oauth", path);
  }
  assert.equal(calls.length, 7);
  assert.ok(calls.every(call => call.startsWith("oauth:https://preview.example")));
});

test("the minimal health endpoint remains public and does not invoke OAuth", async () => {
  const { app, env, calls } = fixture();
  const response = await app.fetch(new Request("https://preview.example/mcp/health"), env, {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ready", transport: "streamable-http", provider: "cloudflare-browser-run" });
  assert.deepEqual(calls, []);
});

test("MCP and OAuth routes fail closed when Preview MCP is disabled or Browser Run is unavailable", async () => {
  for (const env of [{ MCP_ENABLED: "false", BROWSER: {} }, { MCP_ENABLED: "true" }]) {
    const { app } = fixture();
    for (const path of ["/mcp", "/sse", "/_oauth/token", "/.well-known/oauth-authorization-server"]) {
      const response = await app.fetch(new Request("https://preview.example" + path), env, {});
      assert.equal(response.status, 503, path);
    }
  }
});

test("ordinary application routes bypass the MCP OAuth provider", async () => {
  const { app, env, calls } = fixture();
  const response = await app.fetch(new Request("https://preview.example/projects/demo/"), env, {});
  assert.equal(await response.text(), "app");
  assert.deepEqual(calls, ["worker:/projects/demo/"]);
});
