import { writeFileSync } from "node:fs";

const fail = message => { throw new Error("Preview Worker configuration: " + message); };
const prNumber = process.env.PR_NUMBER ?? "";
const mcpEnabled = process.env.MCP_PREVIEW_ENABLED === "true";

if (!/^\d+$/.test(prNumber) || Number(prNumber) < 1) fail("PR_NUMBER must be a positive integer.");
if (process.env.MCP_PREVIEW_ENABLED !== "true" && process.env.MCP_PREVIEW_ENABLED !== "false") {
  fail("MCP_PREVIEW_ENABLED must be explicitly true or false.");
}

const config = {
  "$schema": "node_modules/wrangler/config-schema.json",
  name: "creator-workspace-kit",
  main: "./_site/_worker.js",
  compatibility_date: "2026-11-29",
  compatibility_flags: ["nodejs_compat"],
  ...(mcpEnabled ? {
    migrations: [
      { tag: "v1", new_sqlite_classes: ["WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"] }
    ]
  } : {}),
  previews: {
    ai: { binding: "AI" },
    ...(mcpEnabled ? {
      browser: { binding: "BROWSER" },
      durable_objects: {
        bindings: [
          { name: "MCP_OBJECT", class_name: "WorkspaceMCP" },
          { name: "BROWSER_SESSION_DO", class_name: "BrowserSessionDO" },
          { name: "BROWSER_SESSION_DIRECTORY", class_name: "BrowserSessionDirectoryDO" }
        ]
      }
    } : {}),
    vars: {
      AI_ENABLED: "true",
      AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast",
      ...(mcpEnabled ? {
        MCP_ENABLED: "true",
        MCP_BROWSER_ENABLED: "true",
        MCP_AUTH_MODE: "none"
      } : {})
    }
  },
  assets: {
    directory: "./_site",
    binding: "ASSETS",
    not_found_handling: "404-page",
    run_worker_first: ["/", "/api/*", ...(mcpEnabled ? ["/mcp*"] : [])]
  }
};

writeFileSync("wrangler.preview.jsonc", JSON.stringify(config, null, 2) + "\n", { flag: "w" });
console.log(mcpEnabled
  ? "Generated PR Preview config with Workers AI and explicitly enabled MCP/browser bindings; no rate limiter."
  : "Generated PR Preview config with Workers AI only; MCP/browser bindings are not configured.");
