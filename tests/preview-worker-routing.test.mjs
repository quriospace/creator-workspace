import assert from "node:assert/strict";
import test from "node:test";
import { createPreviewWorker } from "../src/preview-worker-router.mjs";
const enabledEnv = { MCP_ENABLED: "true", BROWSER: {} };
const ctx = {};
const request = (path, method = "GET", headers) => new Request("https://preview.example" + path, { method, headers });
function fixture({ mcpResponse = new Response("mcp"), sseResponse = new Response("sse"), appResponse = new Response("app"), logger = console } = {}) {
  const calls = [];
  const worker = { fetch: async (...args) => { calls.push(["app", ...args]); return appResponse; } };
  const mcpHandler = { fetch: async (...args) => { calls.push(["mcp", ...args]); return mcpResponse.clone(); } };
  const mcpSseHandler = { fetch: async (...args) => { calls.push(["sse", ...args]); return sseResponse.clone(); } };
  return { handler: createPreviewWorker({ worker, mcpHandler, mcpSseHandler, logger }), calls };
}
test("dispatches Streamable HTTP and legacy SSE routes to their official handlers", async () => {
  const { handler, calls } = fixture();
  assert.equal(await (await handler.fetch(request("/mcp"), enabledEnv, ctx)).text(), "mcp");
  assert.equal(await (await handler.fetch(request("/sse"), enabledEnv, ctx)).text(), "sse");
  assert.equal(await (await handler.fetch(request("/sse/message", "POST"), enabledEnv, ctx)).text(), "sse");
  assert.deepEqual(calls.map(call => call[0]), ["mcp", "sse", "sse"]);
});
test("delegates non-MCP requests unchanged to the application Worker", async () => {
  const { handler, calls } = fixture();
  const req = request("/api/health");
  assert.equal(await (await handler.fetch(req, enabledEnv, ctx)).text(), "app");
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "app");
  assert.equal(calls[0][1], req);
  assert.equal(calls[0][2], enabledEnv);
  assert.equal(calls[0][3], ctx);
});
test("rejects unsupported methods with explicit Allow headers", async () => {
  const { handler, calls } = fixture();
  const mcp = await handler.fetch(request("/mcp", "PUT"), enabledEnv, ctx);
  const sse = await handler.fetch(request("/sse", "DELETE"), enabledEnv, ctx);
  const health = await handler.fetch(request("/mcp/health", "POST"), enabledEnv, ctx);
  assert.equal(mcp.status, 405);
  assert.equal(mcp.headers.get("allow"), "GET, POST, DELETE, OPTIONS");
  assert.equal(sse.status, 405);
  assert.equal(sse.headers.get("allow"), "GET, POST, OPTIONS");
  assert.equal(health.status, 405);
  assert.equal(health.headers.get("allow"), "GET");
  assert.equal(calls.length, 0);
});
test("returns unavailable when the feature flag or Browser binding is missing", async () => {
  const { handler, calls } = fixture();
  for (const env of [{ MCP_ENABLED: "false", BROWSER: {} }, { MCP_ENABLED: "true" }]) {
    assert.equal((await handler.fetch(request("/mcp"), env, ctx)).status, 503);
    assert.equal((await handler.fetch(request("/sse"), env, ctx)).status, 503);
    assert.equal((await handler.fetch(request("/mcp/health"), env, ctx)).status, 503);
  }
  assert.equal(calls.length, 0);
});
test("5xx and exception diagnostics omit response bodies, exception messages and stacks", async () => {
  const entries = [];
  const logger = { log: (...args) => entries.push(args), error: (...args) => entries.push(args) };
  const privateBody = "synthetic-private-response-content";
  const { handler } = fixture({ mcpResponse: new Response(privateBody, { status: 503 }), logger });
  const response = await handler.fetch(request("/mcp", "POST", { "cf-ray": "test-ray" }), enabledEnv, ctx);
  assert.equal(response.status, 503);
  assert.equal(await response.text(), privateBody);
  assert.equal(JSON.stringify(entries).includes(privateBody), false);
  assert.equal(JSON.stringify(entries).includes("responseBody"), false);
  assert.ok(entries.some(entry => entry[0] === "preview-mcp-handler-response-error" && entry[1].errorClass === "mcp_handler_http_5xx"));
  const secretMessage = "synthetic-exception-secret";
  const broken = createPreviewWorker({
    worker: { fetch: async () => new Response("app") },
    mcpHandler: { fetch: async () => { throw new Error(secretMessage); } },
    mcpSseHandler: { fetch: async () => new Response("sse") },
    logger,
  });
  await assert.rejects(broken.fetch(request("/mcp"), enabledEnv, ctx), /synthetic-exception-secret/);
  assert.equal(JSON.stringify(entries).includes(secretMessage), false);
  assert.equal(JSON.stringify(entries).includes("stack"), false);
  assert.ok(entries.some(entry => entry[0] === "preview-mcp-handler-exception" && entry[1].errorClass === "mcp_handler_exception"));
});
