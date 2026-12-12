const endpoint = process.env.MCP_ENDPOINT;
if (!endpoint) {
  throw new Error("MCP_ENDPOINT must identify the Preview /mcp endpoint.");
}

const base = endpoint.endsWith("/") ? endpoint : endpoint + "/";
const healthUrl = new URL("health", base);
const response = await fetch(healthUrl, {
  method: "GET",
  headers: { accept: "application/json" },
});

if (!response.ok) {
  throw new Error(`Preview MCP readiness returned HTTP ${response.status}: ${await response.text()}`);
}

const body = await response.json();
if (
  body.status !== "ready" ||
  body.transport !== "streamable-http" ||
  body.provider !== "cloudflare-browser-run"
) {
  throw new Error("Preview MCP readiness response did not match the expected Cloudflare Playwright MCP service.");
}

console.log("Preview MCP route and Browser binding are ready. No MCP session or Browser Run operation was requested.");
