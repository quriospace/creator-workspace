import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { ensureKvNamespace } from "./cloudflare-resources.mjs";
import { parseAllowedDomains } from "../src/domain-policy.mjs";

const profile = process.env.CW_EXECUTION_PROFILE || "preview";
if (!["preview", "production"].includes(profile)) throw new Error("CW_EXECUTION_PROFILE must be preview or production.");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const token = required("CLOUDFLARE_API_TOKEN");
const accountId = required("CLOUDFLARE_ACCOUNT_ID");
const siteKey = required("BROWSER_MCP_TURNSTILE_SITE_KEY");
const turnstileSecret = required("BROWSER_MCP_TURNSTILE_SECRET_KEY");
const passphrase = required("BROWSER_MCP_OAUTH_PASSPHRASE");
const domains = parseAllowedDomains(required("BROWSER_MCP_ALLOWED_DOMAINS"));
const prNumber = process.env.CW_PULL_REQUEST_NUMBER ? Number(process.env.CW_PULL_REQUEST_NUMBER) : null;
if (prNumber !== null && profile !== "preview") throw new Error("PR-scoped Browser MCP deployments require the preview profile.");
if (prNumber !== null && (!Number.isSafeInteger(prNumber) || prNumber < 1)) throw new Error("CW_PULL_REQUEST_NUMBER must be a positive integer.");
if (passphrase.length < 32) throw new Error("BROWSER_MCP_OAUTH_PASSPHRASE must contain at least 32 characters.");

const workerName = prNumber ? "creator-workspace-browser-mcp-pr-" + prNumber :
  profile === "production" ? "creator-workspace-browser-mcp-production" : "creator-workspace-browser-mcp";
const namespaceTitle = workerName + "-oauth";
const namespace = await ensureKvNamespace({ token, accountId, title: namespaceTitle });
const config = JSON.parse(await readFile(path.join(root, "wrangler.base.jsonc"), "utf8"));
config.name = workerName;
config.kv_namespaces = [{ binding: "OAUTH_KV", id: namespace.id }];
config.vars = {
  ...config.vars,
  TURNSTILE_SITE_KEY: siteKey,
  BROWSER_MCP_ALLOWED_DOMAINS: domains.join(",")
};

const temporary = await mkdtemp(path.join(os.tmpdir(), "cw-browser-mcp-"));
const configPath = path.join(root, "wrangler.runtime-" + process.pid + ".jsonc");
const secretsPath = path.join(temporary, "secrets.json");
const require = createRequire(import.meta.url);
const wranglerEntry = require.resolve("wrangler");
const wranglerEnvironment = {
  PATH: process.env.PATH || "",
  HOME: process.env.HOME || "",
  ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
  ...(process.env.TEMP ? { TEMP: process.env.TEMP } : {}),
  ...(process.env.TMP ? { TMP: process.env.TMP } : {}),
  CLOUDFLARE_API_TOKEN: token,
  CLOUDFLARE_ACCOUNT_ID: accountId,
  WRANGLER_SEND_METRICS: "false"
};

try {
  await writeFile(configPath, JSON.stringify(config, null, 2) + "\n", { flag: "wx" });
  await writeFile(secretsPath, JSON.stringify({
    TURNSTILE_SECRET_KEY: turnstileSecret,
    MCP_OAUTH_PASSPHRASE: passphrase
  }), { flag: "wx", mode: 0o600 });
  runWrangler(["secret", "bulk", secretsPath, "--config", configPath]);
  const output = runWrangler(["deploy", "--config", configPath]);
  const endpoint = (output.stdout + "\n" + output.stderr).match(/https:\/\/[a-z0-9-]+\.workers\.dev\/?/i)?.[0];
  if (!endpoint) throw new Error("Wrangler deployment completed without returning a workers.dev URL.");
  process.stdout.write("MCP_ENDPOINT=" + endpoint.replace(/\/$/, "") + "\n");
} finally {
  await rm(configPath, { force: true });
  await rm(temporary, { recursive: true, force: true });
}

function runWrangler(args) {
  const result = spawnSync(process.execPath, [wranglerEntry, ...args], {
    cwd: root, env: wranglerEnvironment, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error || result.status !== 0) {
    throw new Error("Cloudflare Wrangler " + args[0] + " failed" +
      (result.status === null ? "." : " with exit code " + result.status + "."));
  }
  return result;
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(name + " is required.");
  return value;
}
