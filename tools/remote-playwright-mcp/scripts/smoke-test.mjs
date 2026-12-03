import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const endpoint = process.env.REMOTE_BROWSER_MCP_ENDPOINT;
if (!endpoint) throw new Error("REMOTE_BROWSER_MCP_ENDPOINT is required.");

const authMode = process.env.REMOTE_BROWSER_AUTH_MODE ?? "none";
const browserEnabled = process.env.REMOTE_BROWSER_ENABLED === "true";
const headers = {};
if (process.env.REMOTE_BROWSER_MCP_AUTH_HEADER) {
  headers.Authorization = process.env.REMOTE_BROWSER_MCP_AUTH_HEADER;
}

async function expectUnauthorized(label, authorization) {
  const requestHeaders = { "content-type": "application/json" };
  if (authorization) requestHeaders.Authorization = authorization;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: requestHeaders,
    body: "{}",
    redirect: "manual",
  });

  if (response.status !== 401) {
    const detail = await response.text();
    throw new Error(label + " request must receive HTTP 401; received HTTP " + response.status + ". Response: " + detail.slice(0, 200));
  }
  console.log(label + " request correctly received HTTP 401.");
}

if (authMode === "bearer") {
  if (!headers.Authorization?.startsWith("Bearer ")) {
    throw new Error("Bearer mode requires REMOTE_BROWSER_MCP_AUTH_HEADER for the positive MCP connection test.");
  }
  await expectUnauthorized("Missing bearer token");
  await expectUnauthorized("Incorrect bearer token", "Bearer invalid-smoke-test-token");
}

const client = new Client(
  { name: "creator-workspace-deployment-smoke-test", version: "1.0.0" },
  { capabilities: {} },
);
const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
  requestInit: { headers },
});

try {
  await client.connect(transport);
  const result = await client.listTools();
  const names = result.tools.map((tool) => tool.name);

  if (browserEnabled) {
    if (!names.includes("browser_navigate")) {
      throw new Error('Browser endpoint did not expose expected Playwright tool "browser_navigate". Discovered: ' + (names.join(", ") || "(none)"));
    }
    console.log("MCP browser endpoint initialized and exposed browser_navigate; discovered " + names.length + " tools.");
  } else {
    if (!names.includes("ping")) {
      throw new Error("Diagnostic endpoint did not expose ping. Discovered: " + (names.join(", ") || "(none)"));
    }
    const ping = await client.callTool({ name: "ping", arguments: {} });
    if (ping.isError) throw new Error("Diagnostic ping tool returned an MCP error.");
    console.log("MCP diagnostic endpoint initialized and ping succeeded.");
  }
} finally {
  await client.close();
}
