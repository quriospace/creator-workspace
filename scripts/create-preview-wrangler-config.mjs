import { writeFileSync } from "node:fs";

const fail = message => { throw new Error("Preview Worker configuration: " + message); };
const namespaceId = process.env.PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID?.trim() ?? "";
const aiRequested = process.env.PREVIEW_AI_ENABLED === "true";
const prNumber = process.env.PR_NUMBER ?? "";

if (!/^\d+$/.test(prNumber) || Number(prNumber) < 1) fail("PR_NUMBER must be a positive integer.");
if (namespaceId && !/^\d+$/.test(namespaceId)) fail("PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID must be a numeric Cloudflare rate-limit namespace ID.");
if (aiRequested && !namespaceId) fail("PREVIEW_AI_ENABLED=true requires a dedicated Preview-only PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID.");

const aiEnabled = aiRequested && Boolean(namespaceId);
const config = {
  "$schema": "node_modules/wrangler/config-schema.json",
  name: "creator-workspace-kit",
  main: "./_site/_worker.js",
  compatibility_date: "2026-11-29",
  previews: {},
  ...(aiEnabled ? {
    ai: { binding: "AI" },
    ratelimits: [{
      name: "AI_RATE_LIMITER",
      namespace_id: namespaceId,
      simple: { limit: 5, period: 60 }
    }]
  } : {}),
  vars: {
    AI_ENABLED: String(aiEnabled),
    ...(aiEnabled ? { AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast" } : {})
  },
  assets: {
    directory: "./_site",
    binding: "ASSETS",
    not_found_handling: "404-page",
    run_worker_first: ["/", "/api/*"]
  }
};

writeFileSync("wrangler.preview.jsonc", JSON.stringify(config, null, 2) + "\n", { flag: "w" });
console.log(aiEnabled
  ? "Generated isolated PR Preview config with Workers AI and the dedicated Preview rate limiter enabled."
  : "Generated isolated PR Preview config with optional inference disabled; project and capability routes remain composed.");
