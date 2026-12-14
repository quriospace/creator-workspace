#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { projectWorkerConfig } from "./project-worker-config.mjs";

const selection = JSON.parse(readFileSync("_src/selection.json", "utf8"));
const [requestedMode, selectedProjectId] = process.argv.slice(2);
if (!["preview", "production"].includes(selection.build_type) || requestedMode !== selection.build_type) {
  throw new Error("Usage: build-project-workers.mjs <preview|production> <project-id>.");
}
if (!selectedProjectId || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(selectedProjectId)) {
  throw new Error("A valid project ID is required.");
}
if (selection.projects.length !== 1 || selection.projects[0].id !== selectedProjectId) {
  throw new Error("Prepared source must contain exactly the requested project: " + selectedProjectId);
}

const id = selectedProjectId;
const source = path.resolve("_build/projects", id);
if (!existsSync(path.join(source, "project.json")) ||
    !existsSync(path.join(source, "server.js")) ||
    !existsSync(path.join(source, "index.html"))) {
  throw new Error("Incomplete portable project build: " + id);
}

const outputRoot = path.resolve("_project-workers");
rmSync(outputRoot, { recursive: true, force: true });
const destination = path.join(outputRoot, id);
const assets = path.join(destination, "assets");
mkdirSync(assets, { recursive: true });
for (const entry of readdirSync(source)) {
  if (entry !== "server.js") cpSync(path.join(source, entry), path.join(assets, entry), { recursive: true });
}
const manifest = JSON.parse(readFileSync(path.join(source, "project.json"), "utf8"));
if (manifest.id !== id) throw new Error("Project artifact ID mismatch: " + id);

execFileSync(process.execPath, [
  "scripts/generate-runtime-registry.mjs",
  "--projects-dir", "_build/projects",
  "--capabilities-dir", "_build/capabilities",
  "--project-ids", id,
  "--catalog-project-ids", id,
  "--build-type", selection.build_type,
  "--output", "src/generated/project-runtime-registry.ts",
  "--standalone"
], { stdio: "inherit" });
execFileSync("npx", [
  "esbuild", "src/project-worker.ts", "--bundle", "--format=esm",
  "--platform=browser", "--target=es2022",
  "--outfile=" + path.join(destination, "_worker.js")
], { stdio: "inherit" });
if (!existsSync(path.join(destination, "_worker.js"))) throw new Error("Missing standalone Worker bundle: " + id);

writeFileSync(path.join(destination, "wrangler.jsonc"), JSON.stringify(projectWorkerConfig(id, "production"), null, 2) + "\n");
writeFileSync(path.join(destination, "wrangler.preview.jsonc"), JSON.stringify(projectWorkerConfig(id, "preview"), null, 2) + "\n");
writeFileSync(path.join(outputRoot, "manifest.json"), JSON.stringify({
  schema_version: 1,
  build_type: selection.build_type,
  project_id: id
}, null, 2) + "\n");
console.log("Built independent project Worker artifact for " + id + " (" + selection.build_type + ").");
