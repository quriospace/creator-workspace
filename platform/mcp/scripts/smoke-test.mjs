import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const endpoint = process.env.MCP_ENDPOINT;
if (!endpoint) throw new Error("MCP_ENDPOINT is required.");

const authMode = process.env.MCP_AUTH_MODE ?? "bearer";
const browserEnabled = process.env.MCP_BROWSER_TOOLS_ENABLED === "true" || process.env.MCP_BROWSER_ENABLED === "true";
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

const browserCreateCooldownMs = Math.max(0, Number(process.env.MCP_BROWSER_CREATE_COOLDOWN_MS ?? 20_000));
let lastBrowserAcquireAt = 0;
async function waitForBrowserAcquireCooldown() {
  const remaining = lastBrowserAcquireAt + browserCreateCooldownMs - Date.now();
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}
async function createBrowserSession() {
  await waitForBrowserAcquireCooldown();
  lastBrowserAcquireAt = Date.now();
  return parseToolJson(await callTool("browser_session_create", {}));
}
async function resetBrowserSession(sessionId) {
  await waitForBrowserAcquireCooldown();
  lastBrowserAcquireAt = Date.now();
  return parseToolJson(await callTool("browser_session_reset", { sessionId }));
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

    const sessionIds = [];
    const created = await createBrowserSession();
    const sessionId = created.sessionId;
    if (typeof sessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
      throw new Error("Session creation did not return an opaque UUID.");
    }
    sessionIds.push(sessionId);

    try {
      await callTool("browser_navigate", { sessionId, url: "https://example.com" });
      const mcpSnapshot = parseToolJson(await callTool("browser_snapshot", { sessionId }));
      if (!mcpSnapshot.url?.startsWith("https://example.com")) {
        throw new Error("MCP navigation did not reach example.com: " + JSON.stringify(mcpSnapshot));
      }

      const initialTabs = parseToolJson(await callTool("browser_tabs_list", { sessionId }));
      if (initialTabs.tabs?.length !== 1 || initialTabs.tabs[0].pageIndex !== 0 || !initialTabs.tabs[0].url?.startsWith("https://example.com")) {
        throw new Error("MCP tab listing did not return the initial tab at index 0: " + JSON.stringify(initialTabs));
      }

      const openedTab = parseToolJson(await callTool("browser_tab_open", { sessionId, url: "https://example.org" }));
      if (openedTab.pageIndex !== 1) {
        throw new Error("A newly opened tab must be appended at stable index 1: " + JSON.stringify(openedTab));
      }
      const openedSnapshot = parseToolJson(await callTool("browser_snapshot", { sessionId, pageIndex: 1 }));
      if (!openedSnapshot.url?.startsWith("https://example.org")) {
        throw new Error("The new tab's returned index did not identify the new page: " + JSON.stringify(openedSnapshot));
      }
      const twoTabs = parseToolJson(await callTool("browser_tabs_list", { sessionId }));
      if (twoTabs.tabs?.length !== 2 ||
          !twoTabs.tabs[0].url?.startsWith("https://example.com") ||
          !twoTabs.tabs[1].url?.startsWith("https://example.org")) {
        throw new Error("Tab order changed after Browser Run reconnect: " + JSON.stringify(twoTabs));
      }

      await callTool("browser_tab_select", { sessionId, pageIndex: 0 });
      const selectedSnapshot = parseToolJson(await callTool("browser_snapshot", { sessionId }));
      if (!selectedSnapshot.url?.startsWith("https://example.com")) {
        throw new Error("Selecting tab 0 did not select the original page: " + JSON.stringify(selectedSnapshot));
      }
      await callTool("browser_tab_close", { sessionId, pageIndex: 1 });
      const oneTab = parseToolJson(await callTool("browser_tabs_list", { sessionId }));
      if (oneTab.tabs?.length !== 1 || !oneTab.tabs[0].url?.startsWith("https://example.com")) {
        throw new Error("Closing tab 1 did not preserve the original tab: " + JSON.stringify(oneTab));
      }

      // Keep two sessions active simultaneously and verify their page state is independent.
      const secondCreated = await createBrowserSession();
      const secondSessionId = secondCreated.sessionId;
      if (typeof secondSessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(secondSessionId) || secondSessionId === sessionId) {
        throw new Error("Second session creation did not return a distinct opaque UUID.");
      }
      sessionIds.push(secondSessionId);
      await callTool("browser_navigate", { sessionId: secondSessionId, url: "https://example.org" });
      const firstIsolated = parseToolJson(await callTool("browser_snapshot", { sessionId }));
      const secondIsolated = parseToolJson(await callTool("browser_snapshot", { sessionId: secondSessionId }));
      if (!firstIsolated.url?.startsWith("https://example.com") || !secondIsolated.url?.startsWith("https://example.org")) {
        throw new Error("Concurrent browser sessions shared page state: " + JSON.stringify({ firstIsolated, secondIsolated }));
      }

      // Reset one session and ensure the other session remains untouched.
      await resetBrowserSession(sessionId);
      const resetSnapshot = parseToolJson(await callTool("browser_snapshot", { sessionId }));
      const secondAfterReset = parseToolJson(await callTool("browser_snapshot", { sessionId: secondSessionId }));
      if (resetSnapshot.url !== "about:blank" || !secondAfterReset.url?.startsWith("https://example.org")) {
        throw new Error("Reset did not isolate session state: " + JSON.stringify({ resetSnapshot, secondAfterReset }));
      }
      await callTool("browser_navigate", { sessionId, url: "https://example.com" });

      // The REST API must see the same page/session created and navigated through MCP.
      const restStatus = await rest("/sessions/" + sessionId);
      if (restStatus.status !== "active") throw new Error("REST did not see the MCP-created session as active.");
      const restTabs = await rest("/sessions/" + sessionId + "/tabs");
      if (restTabs.tabs?.length !== 1 || !restTabs.tabs[0].url?.startsWith("https://example.com")) {
        throw new Error("REST did not see the MCP tab list and selected page: " + JSON.stringify(restTabs));
      }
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
      await callTool("browser_navigate_back", { sessionId });
      const backSnapshot = parseToolJson(await callTool("browser_snapshot", { sessionId }));
      if (!backSnapshot.url?.startsWith("https://example.com")) {
        throw new Error("Browser back navigation did not restore the previous page: " + JSON.stringify(backSnapshot));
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

      console.log("MCP browser tools verified: stable tab list/index/select/close, two isolated concurrent sessions, reset isolation, REST/MCP shared state in both directions, back navigation, and PNG screenshot (" + bytes.length + " bytes).");
    } finally {
      for (const id of [...sessionIds].reverse()) {
        await rest("/sessions/" + id, "DELETE");
      }
    }

    for (const id of sessionIds) {
      const closed = parseToolJson(await callTool("browser_session_status", { sessionId: id }));
      if (closed.status !== "absent") {
        throw new Error("Session cleanup did not release " + id + "; MCP status returned " + JSON.stringify(closed));
      }
    }
    console.log("REST session cleanup was confirmed through MCP for both concurrent sessions.");
  }
} finally {
  await client.close();
}
