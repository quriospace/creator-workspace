import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureKvNamespace } from "./cloudflare-resources.mjs";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const token = required("CLOUDFLARE_API_TOKEN"), accountId = required("CLOUDFLARE_ACCOUNT_ID");
const siteKey = required("TURNSTILE_SITE_KEY"), turnstileSecret = required("TURNSTILE_SECRET_KEY");
const passphrase = required("MCP_OAUTH_PASSPHRASE"), prNumber = Number(required("PR_NUMBER"));
if (!Number.isInteger(prNumber) || prNumber < 1) throw new Error("PR_NUMBER must be a positive integer.");
if (passphrase.length < 32) throw new Error("MCP_OAUTH_PASSPHRASE must contain at least 32 characters.");
const workerName = "creator-workspace-browser-mcp-pr-" + prNumber;
const namespace = await ensureKvNamespace({ token, accountId, title: workerName + "-oauth" });
const config = JSON.parse(readFileSync(path.join(root, "wrangler.preview.jsonc"), "utf8"));
config.name = workerName;
config.previews.kv_namespaces = [{ binding: "OAUTH_KV", id: namespace.id }];
config.previews.vars.TURNSTILE_SITE_KEY = siteKey;
writeFileSync(path.join(root, "wrangler.preview.runtime.jsonc"), JSON.stringify(config, null, 2) + "\n");
writeFileSync(path.join(process.env.RUNNER_TEMP, "browser-mcp-secrets.json"), JSON.stringify({ TURNSTILE_SECRET_KEY: turnstileSecret, MCP_OAUTH_PASSPHRASE: passphrase }), { mode: 0o600 });
function required(name) { const value = process.env[name]; if (!value) throw new Error(name + " is required."); return value; }
