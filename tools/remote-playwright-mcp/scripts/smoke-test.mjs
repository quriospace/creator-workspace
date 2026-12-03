import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const endpoint = process.env.REMOTE_BROWSER_MCP_ENDPOINT;
if (!endpoint) throw new Error("REMOTE_BROWSER_MCP_ENDPOINT is required.");

const headers = {};
if (process.env.REMOTE_BROWSER_MCP_AUTH_HEADER) {
  headers.Authorization = process.env.REMOTE_BROWSER_MCP_AUTH_HEADER;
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
  if (names.length === 0) {
    throw new Error("MCP initialized successfully but returned no tools.");
  }

  if (process.env.REMOTE_BROWSER_ENABLED === "true") {
    console.log(`MCP browser endpoint initialized; discovered ${names.length} tools.`);
  } else {
    if (!names.includes("ping")) {
      throw new Error(`Diagnostic endpoint did not expose ping. Discovered: ${names.join(", ")}`);
    }
    const ping = await client.callTool({ name: "ping", arguments: {} });
    if (ping.isError) throw new Error("Diagnostic ping tool returned an MCP error.");
    console.log("MCP diagnostic endpoint initialized and ping succeeded.");
  }
} finally {
  await client.close();
}
