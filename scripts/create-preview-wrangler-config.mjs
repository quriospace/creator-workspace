import { writeFileSync } from "node:fs";

const fail = message => { throw new Error("Preview Worker configuration: " + message); };
// Cloudflare rate-limit namespace IDs are user-defined numeric identifiers, not provisioned resources.
// Keep this stable and distinct from the Production namespace ID in wrangler.jsonc.
const PREVIEW_RATE_LIMIT_NAMESPACE_ID = "1469613336";
const prNumber = process.env.PR_NUMBER ?? "";

if (!/^\d+$/.test(prNumber) || Number(prNumber) < 1) fail("PR_NUMBER must be a positive integer.");

const config = {
  "$schema": "node_modules/wrangler/config-schema.json",
  name: "creator-workspace-kit",
  main: "./_site/_worker.js",
  compatibility_date: "2026-11-29",
  previews: {},
  ai: { binding: "AI" },
  ratelimits: [{
    name: "AI_RATE_LIMITER",
    namespace_id: PREVIEW_RATE_LIMIT_NAMESPACE_ID,
    simple: { limit: 5, period: 60 }
  }],
  vars: {
    AI_ENABLED: "true",
    AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast"
  },
  assets: {
    directory: "./_site",
    binding: "ASSETS",
    not_found_handling: "404-page",
    run_worker_first: ["/", "/api/*"]
  }
};

writeFileSync("wrangler.preview.jsonc", JSON.stringify(config, null, 2) + "\n", { flag: "w" });
console.log("Generated PR Preview config with Workers AI enabled and the fixed shared Preview-only rate limiter.");
