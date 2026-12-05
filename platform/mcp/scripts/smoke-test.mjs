import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const endpoint = process.env.MCP_ENDPOINT;
if (!endpoint) throw new Error("MCP_ENDPOINT is required.");

const authMode = process.env.MCP_AUTH_MODE ?? "bearer";
const browserEnabled = process.env.MCP_BROWSER_ENABLED === "true";
const headers = {};
if (process.env.MCP_AUTH_HEADER) {
  headers.Authorization = process.env.MCP_AUTH_HEADER;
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
    throw new Error("Bearer mode requires MCP_AUTH_HEADER for the positive MCP connection test.");
  }
  await expectUnauthorized("Missing bearer token");
  await expectUnauthorized("Incorrect bearer token", "Bearer invalid-smoke-test-token");
}

const client = new Client(
  { name: "creator-workspace-mcp-smoke-test", version: "2.0.0" },
  { capabilities: {} },
);
const transport = new StreamableHTTPClientTransport(new URL(endpoint), {
  requestInit: { headers },
});
const apiBase = new URL(endpoint);
apiBase.pathname = "/api/v1";
apiBase.search = "";
apiBase.hash = "";

async function rest(path, method = "GET", body) {
  const response = await fetch(new URL(path.replace(/^\//, ""), apiBase.toString().replace(/\/$/, "") + "/"), {
    method,
    headers: {
      ...headers,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let value;
  try { value = text ? JSON.parse(text) : {}; } catch { value = { raw: text }; }
  if (!response.ok) {
    throw new Error("REST " + method + " " + path + " failed with HTTP " + response.status + ": " + JSON.stringify(value).slice(0, 300));
  }
  return value;
}

async function callTool(name, args) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) {
    const message = result.content.find((item) => item.type === "text")?.text ?? "MCP tool failed.";
    throw new Error(name + ": " + message);
  }
  return result;
}

function parseToolJson(result) {
  const text = result.content.find((item) => item.type === "text")?.text;
  if (!text) throw new Error("MCP tool did not return a text JSON result.");
  return JSON.parse(text);
}

try {
  await client.connect(transport);
  const result = await client.listTools();
  const names = new Set(result.tools.map((tool) => tool.name));

  if (!browserEnabled) {
    if (!names.has("workspace_health") || !names.has("list_projects")) {
      throw new Error("Workspace MCP gateway is missing its platform tools. Discovered: " + [...names].join(", "));
    }
    const health = parseToolJson(await callTool("workspace_health", {}));
    if (!health.ok || health.runtime !== "creator-workspace") throw new Error("Workspace health tool returned an unexpected result.");
    parseToolJson(await callTool("list_projects", {}));
    console.log("Workspace MCP gateway initialized; platform health and project catalogue tools succeeded.");
  } else {
    const requiredTools = [
      "browser_session_create",
      "browser_session_status",
      "browser_session_reset",
      "browser_session_close",
      "browser_tabs_list",
      "browser_tab_open",
      "browser_tab_select",
      "browser_tab_close",
      "browser_navigate",
      "browser_navigate_back",
      "browser_reload",
      "browser_snapshot",
      "browser_screenshot",
      "browser_click",
      "browser_type",
      "browser_press_key",
      "browser_select_option",
      "browser_wait_for",
    ];
    const missing = requiredTools.filter((name) => !names.has(name));
    if (missing.length > 0) {
      throw new Error("Browser endpoint is missing kit-owned tools: " + missing.join(", ") + ". Discovered: " + [...names].join(", "));
    }

    const created = parseToolJson(await callTool("browser_session_create", {}));
    const sessionId = created.sessionId;
    if (typeof sessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
      throw new Error("Session creation did not return an opaque UUID.");
    }

    try {
      await callTool("browser_navigate", { sessionId, url: "https://example.com" });
      const mcpSnapshot = parseToolJson(await callTool("browser_snapshot", { sessionId }));
      if (!mcpSnapshot.url?.startsWith("https://example.com")) {
        throw new Error("MCP navigation did not reach example.com: " + JSON.stringify(mcpSnapshot));
      }

      // The REST API must see the same page/session created and navigated through MCP.
      const restStatus = await rest("/sessions/" + sessionId);
      if (restStatus.status !== "active") throw new Error("REST did not see the MCP-created session as active.");
      const restSnapshot = await rest("/sessions/" + sessionId + "/snapshot");
      if (!restSnapshot.url?.startsWith("https://example.com")) {
        throw new Error("REST did not see the page opened through MCP: " + JSON.stringify(restSnapshot));
      }

      // Reverse the direction: REST navigates, then MCP reads the same browser state.
      await rest("/sessions/" + sessionId + "/navigate", "POST", { url: "https://example.org" });
      const crossInterfaceSnapshot = parseToolJson(await callTool("browser_snapshot", { sessionId }));
      if (!crossInterfaceSnapshot.url?.startsWith("https://example.org")) {
        throw new Error("MCP did not see the navigation performed through REST: " + JSON.stringify(crossInterfaceSnapshot));
      }

      const screenshot = await callTool("browser_screenshot", { sessionId });
      const image = screenshot.content.find((item) =>
        item.type === "image" && typeof item.data === "string" &&
        item.data.length > 0 && typeof item.mimeType === "string" &&
        item.mimeType === "image/png",
      );
      if (!image) throw new Error("Browser screenshot did not return a non-empty PNG image block.");
      const bytes = Buffer.from(image.data, "base64");
      if (bytes.length < 8 || bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
        throw new Error("Screenshot image bytes are not a valid PNG.");
      }

      console.log("MCP/REST session reuse verified. MCP navigated to example.com; REST observed it, navigated to example.org; MCP observed the same updated page; screenshot returned " + bytes.length + " PNG bytes.");
    } finally {
      await rest("/sessions/" + sessionId, "DELETE");
    }

    const closed = parseToolJson(await callTool("browser_session_status", { sessionId }));
    if (closed.status !== "absent") {
      throw new Error("REST close did not release the session; MCP status returned " + JSON.stringify(closed));
    }
    console.log("Session close through REST was confirmed through MCP.");
  }
} finally {
  await client.close();
}
