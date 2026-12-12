import { writeFileSync } from "node:fs";

const fail = message => { throw new Error("Preview Worker configuration: " + message); };
const prNumber = process.env.PR_NUMBER ?? "";
const browserMcpSetting = process.env.PREVIEW_BROWSER_MCP_ENABLED ?? "false";

if (!/^\d+$/.test(prNumber) || Number(prNumber) < 1) {
  fail("PR_NUMBER must be a positive integer.");
}
if (!["true", "false"].includes(browserMcpSetting)) {
  fail("PREVIEW_BROWSER_MCP_ENABLED must be true or false.");
}

const browserMcpEnabled = browserMcpSetting === "true";
const config = {
  "$schema": "node_modules/wrangler/config-schema.json",
  name: "creator-workspace-kit",
  main: "./_site/_worker.js",
  compatibility_date: "2026-11-29",
  compatibility_flags: browserMcpEnabled
    ? ["nodejs_compat", "no_websocket_standard_binary_type"]
    : ["nodejs_compat"],
  migrations: browserMcpEnabled
    ? [{ tag: "v1", new_sqlite_classes: ["WorkspaceMCP"] }]
    : [],
  previews: {
    ai: { binding: "AI" },
    ...(browserMcpEnabled
      ? {
          browser: { binding: "BROWSER" },
          durable_objects: {
            bindings: [{ name: "MCP_OBJECT", class_name: "WorkspaceMCP" }]
          }
        }
      : {}),
    vars: {
      AI_ENABLED: "true",
      AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast",
      MCP_ENABLED: browserMcpEnabled ? "true" : "false",
      ...(browserMcpEnabled ? { MCP_AUTH_MODE: "none" } : {})
    }
  },
  assets: {
    directory: "./_site",
    binding: "ASSETS",
    not_found_handling: "404-page",
    run_worker_first: browserMcpEnabled ? ["/", "/api/*", "/mcp*"] : ["/", "/api/*"]
  }
};

writeFileSync("wrangler.preview.jsonc", JSON.stringify(config, null, 2) + "\n", { flag: "w" });
console.log(
  browserMcpEnabled
    ? "Generated the general Preview configuration with optional Cloudflare Playwright MCP enabled."
    : "Generated the general Preview configuration without browser MCP bindings."
);
