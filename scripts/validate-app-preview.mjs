import assert from "node:assert/strict";
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const provider = "@creator-workspace/provider-cloudflare-deployment";
const assets = {
  directory: "./dist",
  binding: "ASSETS",
  not_found_handling: "404-page",
  run_worker_first: true
};
const expected = {
  "identity-hub": {
    variables: ["IDENTITY_PROVIDER_URL", "IDENTITY_PROVIDER_PUBLISHABLE_KEY", "IDENTITY_COOKIE_DOMAIN", "IDENTITY_ALLOWED_APP_ORIGINS", "IDENTITY_COOKIE_NAME"],
    secrets: ["IDENTITY_COOKIE_SECRET"],
    wrangler: {
      name: "identity-hub-preview",
      main: "./worker/index.mjs",
      compatibility_date: "2026-12-17",
      workers_dev: true,
      assets
    }
  },
  "idea-garden": {
    variables: ["TURNSTILE_SITE_KEY", "SOURCE_COMMIT", "IDENTITY_HUB_HOST", "SUPABASE_URL", "AI_ENABLED", "AI_MODEL"],
    secrets: ["TURNSTILE_SECRET_KEY", "TURNSTILE_SESSION_SECRET", "SUPABASE_SERVICE_ROLE_KEY"],
    wrangler: {
      name: "idea-garden-preview",
      main: "./worker/index.mjs",
      compatibility_date: "2026-12-17",
      compatibility_flags: ["fetch_redirect_error"],
      workers_dev: true,
      ai: { binding: "AI" },
      services: [{ binding: "IDENTITY_HUB", service: "identity-hub-preview" }],
      assets
    }
  }
};

export async function validateAppPreview(applicationDirectory) {
  const root = path.resolve(applicationDirectory);
  const manifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
  const contract = manifest.creatorWorkspace;
  const policy = expected[contract?.id];
  assert(policy, "Only the Identity Hub and Idea Garden package apps may use the shared Preview deployment workflow.");
  assert.equal(path.basename(root), contract.id, "Selected application path does not match its declared app id.");
  assert.equal(manifest.name, "@creator-workspace/app-" + contract.id, "Application package name does not match its trusted app id.");
  assert.equal(contract.contractVersion, 1, "Unsupported application contract version.");
  assert.deepEqual(contract.artifact, { directory: "dist", entry: "index.html" }, "Preview must deploy the tested dist/index.html artifact.");
  assert.equal(contract.deployment?.provider, provider, "Preview deployment provider must be the trusted Cloudflare provider.");
  const config = contract.deployment?.config;
  assert.deepEqual(Object.keys(config || {}).sort(), ["configFile", "previewConfigFile", "runtimeBindings"]);
  assert.equal(config.configFile, "./wrangler.jsonc", "Production config path must remain canonical.");
  assert.equal(config.previewConfigFile, "./wrangler.preview.jsonc", "Preview must use the dedicated Preview config.");
  assert.deepEqual(Object.keys(config.runtimeBindings || {}).sort(), ["secrets", "variables"]);
  assert.deepEqual(config.runtimeBindings.variables, policy.variables, "Preview runtime variables differ from the trusted app policy.");
  assert.deepEqual(config.runtimeBindings.secrets, policy.secrets, "Preview runtime secrets differ from the trusted app policy.");
  const previewConfig = JSON.parse(await readFile(path.join(root, "wrangler.preview.jsonc"), "utf8"));
  assert.deepEqual(previewConfig, policy.wrangler, "Preview Wrangler config differs from the isolated trusted Preview configuration.");
  return Object.freeze({ application: contract.id, worker: policy.wrangler.name });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await validateAppPreview(process.argv[2]);
  process.stdout.write("Validated isolated Preview config for " + result.application + " (" + result.worker + ").\n");
}
