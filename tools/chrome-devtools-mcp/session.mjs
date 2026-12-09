const action = process.argv[2];
const endpoint = process.env.BROWSER_SESSION_API_URL?.trim();
const token = process.env.BROWSER_SESSION_API_TOKEN?.trim();
const sessionId = process.env.BROWSER_SESSION_ID?.trim();
if (!["create", "status", "close"].includes(action)) throw new Error("Usage: node tools/chrome-devtools-mcp/session.mjs <create|status|close>");
if (!endpoint || !/^https:\/\//i.test(endpoint)) throw new Error("BROWSER_SESSION_API_URL must be the HTTPS /api/v1/browser-sessions endpoint.");
if (!token) throw new Error("BROWSER_SESSION_API_TOKEN is required.");
const url = action === "create" ? endpoint : endpoint.replace(/\/$/, "") + "/" + encodeURIComponent(sessionId || "");
if (action !== "create" && !sessionId) throw new Error("BROWSER_SESSION_ID is required for status and close.");
const response = await fetch(url, { method: action === "create" ? "POST" : action === "status" ? "GET" : "DELETE",
  headers: { Authorization: "Bearer " + token } });
const body = await response.text();
let result;
try { result = body ? JSON.parse(body) : {}; } catch { result = { message: body }; }
if (!response.ok) throw new Error("Browser Session API returned HTTP " + response.status + ": " + JSON.stringify(result));
process.stdout.write(JSON.stringify(result, null, 2) + "\n");
