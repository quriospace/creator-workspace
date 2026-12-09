import { writeFileSync } from "node:fs";

const prNumber = process.env.PR_NUMBER ?? "";
if (!/^\d+$/.test(prNumber) || Number(prNumber) < 1) {
  throw new Error("Preview Worker configuration: PR_NUMBER must be a positive integer.");
}

const config = {
  "$schema": "node_modules/wrangler/config-schema.json",
  name: "creator-workspace-kit",
  main: "./_site/_worker.js",
  compatibility_date: "2026-11-29",
  compatibility_flags: ["nodejs_compat"],
  migrations: [
    { tag: "v1", new_sqlite_classes: ["BrowserSessionDO", "BrowserSessionDirectoryDO"] }
  ],
  previews: {
    ai: { binding: "AI" },
    browser: { binding: "BROWSER" },
    durable_objects: {
      bindings: [
        { name: "BROWSER_SESSION_DO", class_name: "BrowserSessionDO" },
        { name: "BROWSER_SESSION_DIRECTORY", class_name: "BrowserSessionDirectoryDO" }
      ]
    },
    vars: {
      AI_ENABLED: "true",
      AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast",
      BROWSER_SESSION_API_ENABLED: "true"
    }
  },
  assets: {
    directory: "./_site",
    binding: "ASSETS",
    not_found_handling: "404-page",
    run_worker_first: ["/", "/api/*"]
  }
};

writeFileSync("wrangler.preview.jsonc", JSON.stringify(config, null, 2) + "\n", { flag: "w" });
console.log("Generated isolated Browser Run session Preview config for PR " + prNumber + ".");
