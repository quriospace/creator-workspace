import assert from "node:assert/strict";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const baseUrl = requiredUrl("MCP_ENDPOINT");
const transports = [
  {
    name: "Streamable HTTP",
    url: new URL("/mcp", baseUrl),
    create: (url) => new StreamableHTTPClientTransport(url),
  },
  {
    name: "SSE",
    url: new URL("/sse", baseUrl),
    create: (url) => new SSEClientTransport(url),
  },
];

for (const entry of transports) {
  const client = new Client({
    name: "creator-workspace-preview-mcp-smoke",
    version: "1.0.0",
  });
  const transport = entry.create(entry.url);
  let connected = false;

  try {
    await client.connect(transport);
    connected = true;

    const { tools } = await client.listTools();
    assert.ok(tools.length > 0, `${entry.name}: expected at least one MCP tool`);
    assert.ok(
      tools.some((tool) => tool.name === "browser_navigate"),
      `${entry.name}: expected browser_navigate to be advertised`,
    );

    for (const tool of tools) {
      assert.equal(
        tool.inputSchema?.type,
        "object",
        `${entry.name}: ${tool.name} inputSchema.type must be "object"`,
      );
    }

    console.log(`${entry.name}: listed ${tools.length} tools with object input schemas`);
  } finally {
    if (connected) {
      await client.close().catch(() => {});
    } else {
      await transport.close().catch(() => {});
    }
  }
}

function requiredUrl(name) {
  const value = process.env[name];
  if (!value) throw new Error(`${name} must be set`);

  const url = new URL(value);
  if (url.protocol !== "https:") {
    throw new Error(`${name} must use HTTPS`);
  }

  return url;
}
