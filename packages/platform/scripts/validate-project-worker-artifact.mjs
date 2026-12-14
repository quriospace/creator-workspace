#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const id = process.env.PROJECT_ID;
const mode = process.env.PROJECT_BUILD_TYPE;
if (!id || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error("PROJECT_ID is invalid.");
if (!["preview", "production"].includes(mode)) throw new Error("PROJECT_BUILD_TYPE must be preview or production.");

const root = path.resolve("_project-workers", id);
const fail = message => { throw new Error("Single-project Worker artifact rejected: " + message); };
const forbidden = new Set([".git", "node_modules", ".wrangler", ".dev.vars", ".npmrc", ".netrc", "credentials", "credentials.json", "secrets.json", "token.json"]);

function inspect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name), lower = entry.name.toLowerCase();
    if (entry.isSymbolicLink() || forbidden.has(lower) || lower === ".env" || lower.startsWith(".env.") || /\.(pem|key|p12|pfx)$/i.test(lower)) {
      fail("forbidden artifact entry " + file);
    }
    if (entry.isDirectory()) inspect(file);
    else if (!entry.isFile()) fail("unsupported artifact entry " + file);
  }
}

const rootStat = lstatSync(root);
if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) fail("project artifact root must be a real directory.");
inspect(root);

const manifest = JSON.parse(readFileSync(path.join(root, "assets/project.json"), "utf8"));
if (manifest.id !== id) fail("project manifest identity mismatch.");

const expectedKeys = ["$schema", "name", "main", "compatibility_date", "workers_dev", "previews", "assets"];
const expectedAssets = {
  directory: "./assets",
  binding: "ASSETS",
  not_found_handling: "404-page",
  run_worker_first: ["/*"]
};
const usesAi = (manifest.capabilities ?? []).some(pin => ["ai-inference", "learning-assistant"].includes(pin.id));
const expectedPreviewBindings = usesAi ? {
  ai: { binding: "AI" },
  vars: { AI_ENABLED: "true", AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast" }
} : {};

function validateConfig(file, configMode) {
  const config = JSON.parse(readFileSync(path.join(root, file), "utf8"));
  assert.deepStrictEqual(Object.keys(config).sort(), [...expectedKeys].sort(), file + " contains unsupported Wrangler settings.");
  if (config.$schema !== "node_modules/wrangler/config-schema.json") fail(file + " has an unexpected schema reference.");
  if (config.name !== id || config.name.length > 63) fail(file + " Worker name does not match the selected project.");
  if (config.main !== "./_worker.js") fail(file + " must point to the standalone Worker bundle.");
  if (typeof config.compatibility_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(config.compatibility_date)) fail(file + " has an invalid compatibility date.");
  if (config.workers_dev !== true) fail(file + " must enable workers.dev for project hosting.");
  assert.deepStrictEqual(config.assets, expectedAssets, file + " asset routing must match the project Worker contract.");
  assert.deepStrictEqual(config.previews, configMode === "preview" ? expectedPreviewBindings : {}, file + " contains bindings not approved for this project and environment.");
}

validateConfig("wrangler.jsonc", "production");
validateConfig("wrangler.preview.jsonc", "preview");
const selectedConfig = path.join(root, mode === "preview" ? "wrangler.preview.jsonc" : "wrangler.jsonc");
if (!lstatSync(selectedConfig).isFile()) fail("selected Wrangler config is missing.");
if (!lstatSync(path.join(root, "_worker.js")).isFile() || lstatSync(path.join(root, "_worker.js")).size < 100) fail("Worker bundle is missing or too small.");
if (!lstatSync(path.join(root, "assets/index.html")).isFile()) fail("project index.html is missing.");
if (existsSync(path.join(root, "assets/server.js"))) fail("private server.js was copied into public assets.");
console.log("Single-project Worker artifact passed trusted " + mode + " config and content validation for " + id + ".");
