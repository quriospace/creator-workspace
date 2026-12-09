import assert from "node:assert/strict";
import test from "node:test";
import { handleBrowserSessionApiRequest } from "../api.js";

const sessionId = "4a2b7e19-8f43-4e2b-9a1f-6d8e0c4b2a10";
const providerSessionId = "cloudflare-provider-session";

function namespace(fetcher) {
  return { getByName: () => ({ fetch: fetcher }) };
}
function environment(overrides = {}) {
  return {
    BROWSER_SESSION_API_ENABLED: "true",
    BROWSER_SESSION_API_TOKEN: "test-secret",
    BROWSER_SESSION_DIRECTORY: namespace(async () => new Response(JSON.stringify({
      sessionId, providerSessionId, status: "active", created: true,
    }), { status: 201 })),
    BROWSER_SESSION_DO: namespace(async () => new Response(JSON.stringify({
      status: "active", providerSessionId,
    }))),
    ...overrides,
  };
}
const request = (method = "POST", path = "/api/v1/browser-sessions", token = "test-secret") =>
  new Request("https://kit.example" + path, {
    method,
    headers: token ? { Authorization: "Bearer " + token } : {},
  });

test("Browser Session API is disabled unless explicitly enabled", async () => {
  const response = await handleBrowserSessionApiRequest(request(), environment({ BROWSER_SESSION_API_ENABLED: "false" }));
  assert.equal(response.status, 404);
});

test("Browser Session API fails closed without a configured token", async () => {
  const response = await handleBrowserSessionApiRequest(request(), environment({ BROWSER_SESSION_API_TOKEN: undefined }));
  assert.equal(response.status, 503);
});

test("Browser Session API rejects missing or incorrect bearer tokens", async () => {
  assert.equal((await handleBrowserSessionApiRequest(request("POST", undefined, ""), environment())).status, 401);
  assert.equal((await handleBrowserSessionApiRequest(request("POST", undefined, "wrong"), environment())).status, 401);
});

test("create returns the Cloudflare provider session ID without transforming it", async () => {
  const response = await handleBrowserSessionApiRequest(request(), environment());
  assert.equal(response.status, 201);
  const result = await response.json();
  assert.equal(result.sessionId, sessionId);
  assert.equal(result.providerSessionId, providerSessionId);
});
