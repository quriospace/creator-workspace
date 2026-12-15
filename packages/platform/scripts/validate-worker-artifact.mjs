#!/usr/bin/env node
import assert from "node:assert/strict";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseConfigArg, requireAbsolutePaths, requireProjectConfig } from "../src/internal/config.mjs";
import { validateArtifactTree } from "../src/internal/artifact-validation.mjs";

const c = requireAbsolutePaths(requireProjectConfig(parseConfigArg(), ["preview", "production"]), ["artifactDir"]);
const root = path.resolve(c.artifactDir);
const fail = message => { throw new Error("Single-project Worker artifact rejected: " + message); };
validateArtifactTree(root);

const manifest = JSON.parse(readFileSync(path.join(root, "assets/project.json"), "utf8"));
if (manifest.id !== c.projectId) fail("project manifest identity mismatch.");
const keys = ["$schema", "name", "main", "compatibility_date", "workers_dev", "previews", "assets"];
const assets = { directory: "./assets", binding: "ASSETS", not_found_handling: "404-page", run_worker_first: ["/*"] };
const ai = (manifest.capabilities ?? []).some(item => ["ai-inference", "learning-assistant"].includes(item.id));
const bindings = ai ? { ai: { binding: "AI" }, vars: { AI_ENABLED: "true", AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast" } } : {};

function check(file, mode) {
  const config = JSON.parse(readFileSync(path.join(root, file), "utf8"));
  assert.deepStrictEqual(Object.keys(config).sort(), [...keys].sort());
  if (config.$schema !== "node_modules/wrangler/config-schema.json" || config.name !== c.projectId ||
      config.name.length > 63 || config.main !== "./_worker.js" ||
      typeof config.compatibility_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(config.compatibility_date) ||
      config.workers_dev !== true) fail(file + " has invalid Worker identity/config.");
  assert.deepStrictEqual(config.assets, assets);
  assert.deepStrictEqual(config.previews, mode === "preview" ? bindings : {});
}
check("wrangler.jsonc", "production");
check("wrangler.preview.jsonc", "preview");
const selected = path.join(root, c.buildType === "preview" ? "wrangler.preview.jsonc" : "wrangler.jsonc");
for (const file of [selected, path.join(root, "_worker.js"), path.join(root, "assets/index.html")]) {
  if (!existsSync(file) || !lstatSync(file).isFile()) fail("required artifact file missing: " + file);
}
if (existsSync(path.join(root, "assets/server.js"))) fail("private server.js copied into public assets.");
console.log("Validated " + c.buildType + " Worker artifact for " + c.projectId + ".");
