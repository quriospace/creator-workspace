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
  const names = new Set(result.tools.map((tool) => tool.name));

  if (browserEnabled) {
    const requiredTools = [
      "browser_navigate",
      "browser_tab_list",
      "browser_wait_for",
      "browser_generate_playwright_test",
      "browser_screen_capture",
      "browser_screen_click",
    ];
    const missing = requiredTools.filter((name) => !names.has(name));
    if (missing.length > 0) {
      throw new Error("Browser endpoint is missing expected tools: " + missing.join(", ") + ". Discovered: " + [...names].join(", "));
    }

    // Exercise one real browser navigation and a visual capture, not just tool discovery.
    const navigation = await client.callTool({
      name: "browser_navigate",
      arguments: { url: "https://example.com" },
    });
    if (navigation.isError) {
      throw new Error("Live browser navigation smoke test failed.");
    }

    const screenshot = await client.callTool({
      name: "browser_screen_capture",
      arguments: {},
    });
    if (screenshot.isError) {
      throw new Error("Live browser vision capture smoke test failed.");
    }
    const imageContent = screenshot.content.filter(
      (item) => item.type === "image" &&
        typeof item.data === "string" && item.data.length > 0 &&
        typeof item.mimeType === "string" && item.mimeType.startsWith("image/"),
    );
    if (imageContent.length === 0) {
      throw new Error("Live browser vision capture returned no non-empty image content. Content types: " + screenshot.content.map((item) => item.type).join(", "));
    }
    const imageBytes = Buffer.from(imageContent[0].data, "base64");
    if (imageBytes.length === 0) {
      throw new Error("Live browser vision capture returned an image block with no decodable image bytes.");
    }

    console.log("MCP browser endpoint initialized; testing and vision tools were discovered; navigation succeeded; screenshot returned " + imageContent[0].mimeType + " with " + imageBytes.length + " decoded bytes.");
  } else {
    if (!names.has("ping")) {
      throw new Error("Diagnostic endpoint did not expose ping. Discovered: " + [...names].join(", "));
    }
    const ping = await client.callTool({ name: "ping", arguments: {} });
    if (ping.isError) throw new Error("Diagnostic ping tool returned an MCP error.");
    console.log("MCP diagnostic endpoint initialized and ping succeeded.");
  }
} finally {
  await client.close();
}
