import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureKvNamespace } from "./cloudflare-resources.mjs";
import { parseAllowedDomains } from "../src/domain-policy.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const token = required("CLOUDFLARE_API_TOKEN");
const accountId = required("CLOUDFLARE_ACCOUNT_ID");
const siteKey = required("TURNSTILE_SITE_KEY");
const turnstileSecret = required("TURNSTILE_SECRET_KEY");
const passphrase = required("MCP_OAUTH_PASSPHRASE");
const workerName = required("WORKER_NAME");
const namespaceTitle = required("OAUTH_KV_NAMESPACE_TITLE");
const outputName = required("WRANGLER_CONFIG_OUTPUT");
const domains = parseAllowedDomains(required("BROWSER_MCP_ALLOWED_DOMAINS"));

if (!/^[a-z0-9-]+$/.test(workerName) || !/^[a-z0-9-]+$/.test(namespaceTitle)) {
  throw new Error("Worker name and OAuth KV namespace title must contain only lowercase letters, digits and hyphens.");
}
if (!/^[a-z0-9.-]+\.jsonc$/.test(outputName)) {
  throw new Error("WRANGLER_CONFIG_OUTPUT must be a JSONC filename.");
}
if (passphrase.length < 32) throw new Error("MCP_OAUTH_PASSPHRASE must contain at least 32 characters.");
if (!process.env.RUNNER_TEMP) throw new Error("RUNNER_TEMP is required.");

const namespace = await ensureKvNamespace({ token, accountId, title: namespaceTitle });
const config = JSON.parse(readFileSync(path.join(root, "wrangler.preview.jsonc"), "utf8"));
config.name = workerName;
config.previews.kv_namespaces = [{ binding: "OAUTH_KV", id: namespace.id }];
config.previews.vars.TURNSTILE_SITE_KEY = siteKey;
config.previews.vars.BROWSER_MCP_ALLOWED_DOMAINS = domains.join(",");
writeFileSync(path.join(root, outputName), JSON.stringify(config, null, 2) + "\n");
writeFileSync(path.join(process.env.RUNNER_TEMP, "browser-mcp-secrets.json"), JSON.stringify({
  TURNSTILE_SECRET_KEY: turnstileSecret,
  MCP_OAUTH_PASSPHRASE: passphrase
}), { mode: 0o600 });

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required.");
  return value;
}
