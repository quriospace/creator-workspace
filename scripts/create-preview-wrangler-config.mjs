import { writeFileSync } from "node:fs";

const fail = message => { throw new Error("Preview Worker configuration: " + message); };
const prNumber = process.env.PR_NUMBER ?? "";
const browserProvider = (process.env.BROWSER_PROVIDER ?? "cloudflare").trim().toLowerCase();

if (!/^\d+$/.test(prNumber) || Number(prNumber) < 1) fail("PR_NUMBER must be a positive integer.");
if (!["cloudflare", "self-hosted"].includes(browserProvider)) {
  fail("BROWSER_PROVIDER must be cloudflare or self-hosted.");
}

const selfHostedUrl = process.env.SELF_HOSTED_BROWSER_API_URL ?? "";
if (browserProvider === "self-hosted") {
  if (!selfHostedUrl) fail("SELF_HOSTED_BROWSER_API_URL is required for the self-hosted provider.");
  let parsed;
  try { parsed = new URL(selfHostedUrl); } catch { fail("SELF_HOSTED_BROWSER_API_URL must be a valid HTTPS URL."); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    fail("SELF_HOSTED_BROWSER_API_URL must be HTTPS without embedded credentials, query parameters or fragments.");
  }
}

const previewVars = {
  AI_ENABLED: "true",
  AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast",
  MCP_ENABLED: "true",
  BROWSER_ENABLED: "true",
  MCP_BROWSER_TOOLS_ENABLED: "true",
  BROWSER_PROVIDER: browserProvider,
  MCP_AUTH_MODE: "none",
};
if (browserProvider === "self-hosted") {
  previewVars.SELF_HOSTED_BROWSER_API_URL = selfHostedUrl;
  previewVars.SELF_HOSTED_BROWSER_API_AUTH_MODE = "none";
}

const previews = {
  ai: { binding: "AI" },
  ...(browserProvider === "cloudflare" ? { browser: { binding: "BROWSER" } } : {}),
  durable_objects: {
    bindings: [
      { name: "MCP_OBJECT", class_name: "WorkspaceMCP" },
      { name: "BROWSER_SESSION_DO", class_name: "BrowserSessionDO" },
      { name: "BROWSER_SESSION_DIRECTORY", class_name: "BrowserSessionDirectoryDO" }
    ]
  },
  vars: previewVars
};

const config = {
  "$schema": "node_modules/wrangler/config-schema.json",
  name: "creator-workspace-kit",
  main: "./_site/_worker.js",
  compatibility_date: "2026-11-29",
  compatibility_flags: ["nodejs_compat"],
  migrations: [
    { tag: "v1", new_sqlite_classes: ["WorkspaceMCP", "BrowserSessionDO", "BrowserSessionDirectoryDO"] }
  ],
  previews,
  assets: {
    directory: "./_site",
    binding: "ASSETS",
    not_found_handling: "404-page",
    run_worker_first: ["/", "/api/*", "/mcp*"]
  }
};

writeFileSync("wrangler.preview.jsonc", JSON.stringify(config, null, 2) + "\n", { flag: "w" });
console.log("Generated PR Preview config for the " + browserProvider + " browser provider.");
