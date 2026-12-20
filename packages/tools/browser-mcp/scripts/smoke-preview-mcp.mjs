import assert from "node:assert/strict";

const baseUrl = requiredUrl("MCP_ENDPOINT");
const origin = baseUrl.origin;

const protectedRoutes = [
  { name: "Streamable HTTP", path: "/mcp", method: "GET", headers: { accept: "application/json, text/event-stream" } },
  { name: "SSE", path: "/sse", method: "GET", headers: { accept: "text/event-stream" } },
  { name: "SSE message", path: "/sse/message", method: "POST", headers: { "content-type": "application/json" }, body: "{}" },
];

for (const route of protectedRoutes) {
  const response = await fetch(new URL(route.path, baseUrl), {
    method: route.method,
    headers: route.headers,
    body: route.body,
    redirect: "manual",
  });
  assert.equal(response.status, 401, route.name + ": unauthenticated request must be rejected");
  const challenge = response.headers.get("www-authenticate") ?? "";
  assert.match(challenge, /Bearer/i, route.name + ": expected a bearer challenge");
  assert.match(challenge, /resource_metadata=/i, route.name + ": expected protected-resource metadata discovery");
  console.log(route.name + ": unauthenticated request correctly challenged with OAuth");
}

const resourceResponse = await fetch(new URL("/.well-known/oauth-protected-resource", origin));
assert.equal(resourceResponse.status, 200, "protected-resource metadata must be available");
const resource = await resourceResponse.json();
assert.equal(resource.resource, new URL("/", origin).href);
assert.deepEqual(resource.authorization_servers, [origin]);

const authorizationResponse = await fetch(new URL("/.well-known/oauth-authorization-server", origin));
assert.equal(authorizationResponse.status, 200, "authorization-server metadata must be available");
const authorization = await authorizationResponse.json();
assert.equal(authorization.authorization_endpoint, new URL("/_oauth/authorize", origin).href);
assert.equal(authorization.token_endpoint, new URL("/_oauth/token", origin).href);
assert.ok(authorization.code_challenge_methods_supported?.includes("S256"), "OAuth must require PKCE S256");
assert.equal(authorization.client_id_metadata_document_supported, true, "CIMD discovery must be enabled");

const health = await fetch(new URL("/mcp/health", origin));
assert.equal(health.status, 200, "minimal MCP health endpoint remains public");
assert.deepEqual(await health.json(), {
  status: "ready",
  transport: "streamable-http",
  provider: "cloudflare-browser-run",
});

console.log("OAuth metadata, PKCE, CIMD, protected HTTP/SSE routes and public health check passed.");

function requiredUrl(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + " must be set");
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error(name + " must use HTTPS");
  return url;
}
