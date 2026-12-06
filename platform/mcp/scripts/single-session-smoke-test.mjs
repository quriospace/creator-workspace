/**
 * One-session Browser Run POC. Run against a deployed Worker:
 * MCP_ENDPOINT=https://<preview>/mcp MCP_AUTH_MODE=none node platform/mcp/scripts/single-session-smoke-test.mjs
 *
 * Acquires exactly one session, performs incremental MCP interactions against
 * that same context, checks REST/MCP state sharing, then closes it. No reset,
 * second session, concurrency or capacity claims. Uses synthetic data on the
 * public Selenium demo form. A first-acquire 429 is an upstream blocker.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const endpoint = process.env.MCP_ENDPOINT;
if (!endpoint) throw new Error("MCP_ENDPOINT is required.");
const headers = {};
if (process.env.MCP_AUTH_HEADER) headers.Authorization = process.env.MCP_AUTH_HEADER;
const client = new Client({ name: "single-session-browser-poc", version: "1.0.0" }, { capabilities: {} });
const transport = new StreamableHTTPClientTransport(new URL(endpoint), { requestInit: { headers } });
const apiBase = new URL(endpoint);
apiBase.pathname = "/api/v1";
apiBase.search = "";
apiBase.hash = "";

async function callTool(name, args) {
  const result = await client.callTool({ name, arguments: args });
  if (result.isError) throw new Error(name + ": " + (result.content.find(x => x.type === "text")?.text ?? "MCP tool failed."));
  return result;
}
function parse(result) {
  const value = result.content.find(x => x.type === "text")?.text;
  if (!value) throw new Error("Expected JSON text from MCP tool.");
  return JSON.parse(value);
}
async function rest(path, method = "GET") {
  const response = await fetch(new URL(path.replace(/^\//, ""), apiBase.toString().replace(/\/$/, "") + "/"), { method, headers });
  const text = await response.text();
  let value;
  try { value = text ? JSON.parse(text) : {}; } catch { value = { raw: text }; }
  if (!response.ok) throw new Error("REST " + method + " " + path + " HTTP " + response.status + ": " + JSON.stringify(value).slice(0, 300));
  return value;
}

let sessionId;
try {
  await client.connect(transport);
  const tools = new Set((await client.listTools()).tools.map(x => x.name));
  const required = ["browser_session_create","browser_session_status","browser_session_close","browser_tabs_list","browser_navigate","browser_snapshot","browser_type","browser_select_option","browser_click","browser_wait_for","browser_screenshot"];
  const missing = required.filter(x => !tools.has(x));
  if (missing.length) throw new Error("Missing browser tools: " + missing.join(", "));

  // The sole acquire call in this test.
  sessionId = parse(await callTool("browser_session_create", {})).sessionId;
  if (typeof sessionId !== "string" || !/^[0-9a-f-]{36}$/i.test(sessionId)) throw new Error("Session creation did not return an opaque UUID.");

  await callTool("browser_navigate", { sessionId, url: "https://www.selenium.dev/selenium/web/web-form.html" });
  const initial = parse(await callTool("browser_snapshot", { sessionId }));
  if (!initial.url?.includes("/web-form.html")) throw new Error("Initial navigation failed: " + JSON.stringify(initial));

  // Each call reconnects to the same provider session and must retain form state.
  await callTool("browser_type", { sessionId, selector: "#my-text", text: "single-session-poc" });
  await callTool("browser_select_option", { sessionId, selector: "#my-select", value: "2" });
  await callTool("browser_click", { sessionId, selector: "button" });
  await callTool("browser_wait_for", { sessionId, text: "Received!", timeoutMs: 10000 });

  const snapshot = parse(await callTool("browser_snapshot", { sessionId }));
  if (!snapshot.text?.includes("Received!")) throw new Error("Form submission was not visible: " + JSON.stringify(snapshot));
  const tabs = parse(await callTool("browser_tabs_list", { sessionId }));
  if (tabs.tabs?.length !== 1 || !tabs.tabs[0].url?.includes("submitted-form.html")) throw new Error("Unexpected single-session tab state: " + JSON.stringify(tabs));

  const screenshot = await callTool("browser_screenshot", { sessionId });
  const image = screenshot.content.find(x => x.type === "image" && x.mimeType === "image/png" && typeof x.data === "string" && x.data.length > 0);
  if (!image || Buffer.from(image.data, "base64").subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") throw new Error("Screenshot was not a valid PNG.");

  const status = parse(await callTool("browser_session_status", { sessionId }));
  const restStatus = await rest("/sessions/" + sessionId);
  const restSnapshot = await rest("/sessions/" + sessionId + "/snapshot");
  if (status.status !== "active" || restStatus.status !== "active" || !restSnapshot.url?.includes("submitted-form.html")) {
    throw new Error("MCP/REST did not observe the same active browser session.");
  }
  console.log(JSON.stringify({ result: "passed", sessionCount: 1, acquireCount: 1, incrementalOperations: 9, restStateShared: true, screenshotBytes: Buffer.from(image.data, "base64").length }, null, 2));
} finally {
  if (sessionId) {
    await callTool("browser_session_close", { sessionId });
    const status = parse(await callTool("browser_session_status", { sessionId }));
    if (status.status !== "absent") throw new Error("Session cleanup was not confirmed: " + JSON.stringify(status));
    console.log("One browser session closed and absence confirmed.");
  }
  await client.close();
}
