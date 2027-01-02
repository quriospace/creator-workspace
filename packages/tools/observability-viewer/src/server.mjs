import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createObservabilityReader } from "@creator-workspace/platform-observability";

const SITE_FILE = fileURLToPath(new URL("../site/index.html", import.meta.url));

function send(response, status, value, contentType = "application/json; charset=utf-8") {
  response.writeHead(status, {
    "Content-Type": contentType,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'self'; connect-src 'self'; img-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'"
  });
  response.end(contentType.startsWith("application/json") ? JSON.stringify(value) : value);
}

/**
 * Start a read-only local viewer. It binds exclusively to IPv4 loopback and
 * exposes only known observability files, never arbitrary filesystem paths.
 */

export async function startObservabilityViewer({
  workspaceRoot = process.cwd(),
  outputDirectory = ".output",
  port = 4173
} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new TypeError("Port must be an integer between 0 and 65535.");
  }
  const reader = await createObservabilityReader({ workspaceRoot, outputDirectory });
  const html = await readFile(SITE_FILE, "utf8");

  const server = createServer(async (request, response) => {
    try {
      if (request.method !== "GET") {
        response.setHeader("Allow", "GET");
        send(response, 405, { error: "Method not allowed." });
        return;
      }
      const url = new URL(request.url || "/", "http://127.0.0.1");
      if (url.pathname === "/" || url.pathname === "/index.html") {
        send(response, 200, html, "text/html; charset=utf-8");
        return;
      }
      if (url.pathname === "/api/runs") {
        send(response, 200, await reader.listRuns());
        return;
      }
      const runMatch = url.pathname.match(/^\/api\/runs\/([^/]+)$/);
      if (runMatch) {
        const run = await reader.readRun(decodeURIComponent(runMatch[1]));
        send(response, run ? 200 : 404, run || { error: "Run not found." });
        return;
      }
      const workspaceMatch = url.pathname.match(/^\/api\/workspace-runs\/([^/]+)$/);
      if (workspaceMatch) {
        const summary = await reader.readWorkspaceRun(decodeURIComponent(workspaceMatch[1]));
        send(response, summary ? 200 : 404, summary || { error: "Workspace run not found." });
        return;
      }
      send(response, 404, { error: "Not found." });
    } catch (error) {
      send(response, 400, { error: error?.message || "Request failed." });
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  const address = server.address();
  const actualPort = typeof address === "object" && address ? address.port : port;
  return {
    server,
    url: "http://127.0.0.1:" + actualPort + "/",
    close: () => new Promise((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    })
  };
}
