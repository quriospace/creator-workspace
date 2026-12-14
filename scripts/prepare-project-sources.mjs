#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const buildType = process.argv[2];
const selectedProjectId = process.argv[3] ?? null;
if (!["preview", "production"].includes(buildType)) throw new Error("Usage: prepare-project-sources.mjs <preview|production> [project-id]");
if (selectedProjectId && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(selectedProjectId)) throw new Error("Invalid project ID: " + selectedProjectId);
rmSync("_src", { recursive: true, force: true });
mkdirSync("_src/projects", { recursive: true });
mkdirSync("_src/capabilities", { recursive: true });

const registry = JSON.parse(readFileSync("projects/index.json", "utf8"));
const portfolio = JSON.parse(readFileSync("releases/portfolio.json", "utf8"));
const available = buildType === "preview"
  ? registry.projects.map(({ id }) => ({ id }))
  : portfolio.projects.map(({ project_id: id, tag }) => ({ id, tag }));
const selected = selectedProjectId
  ? available.filter(item => item.id === selectedProjectId)
  : available;
if (selectedProjectId && selected.length !== 1) {
  throw new Error(buildType === "preview"
    ? "Project is not registered for Preview: " + selectedProjectId
    : "Project is not selected in the Production portfolio: " + selectedProjectId);
}
const blocked = new Set([".git", "node_modules", "dist", ".wrangler", ".dev.vars", ".npmrc", ".netrc", ".aws", ".ssh", ".ds_store", "thumbs.db", "credentials", "credentials.json", "secrets.json", "token.json"]);
function excluded(name) {
  const value = name.toLowerCase();
  return blocked.has(value) || value === ".env" || value.startsWith(".env.") || [".pem", ".key", ".p12", ".pfx"].some(ext => value.endsWith(ext));
}
function copySafe(source, destination) {
  cpSync(source, destination, { recursive: true, filter(entry) {
    const relative = path.relative(source, entry);
    return !relative || !relative.split(path.sep).some(excluded);
  }});
}
function extractTag(tag, sourcePath, destination) {
  if (!/^([a-z0-9-]+)\/([a-z0-9-]+)\/v\d+\.\d+\.\d+$/.test(tag)) throw new Error("Invalid immutable release tag: " + tag);
  const archive = execFileSync("git", ["archive", "--format=tar", tag, sourcePath]);
  execFileSync("tar", ["-x", "-C", destination, "--strip-components=2"], { input: archive });
}
const readManifest = file => JSON.parse(readFileSync(file, "utf8"));
const validPin = pin => pin && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(pin.id) &&
  /^\d+\.\d+\.\d+$/.test(pin.version) && pin.tag === "capability/" + pin.id + "/v" + pin.version;
const requiredCapabilities = new Map();
function registerPin(pin) {
  if (!validPin(pin)) throw new Error("Invalid pinned capability dependency: " + JSON.stringify(pin));
  const previous = requiredCapabilities.get(pin.id);
  if (previous && (previous.version !== pin.version || previous.tag !== pin.tag)) {
    throw new Error("Conflicting pinned versions of capability " + pin.id + ": " + previous.version + " and " + pin.version);
  }
  requiredCapabilities.set(pin.id, pin);
}
const projectEntries = [];
for (const item of selected) {
  const target = path.resolve("_src/projects", item.id);
  mkdirSync(target, { recursive: true });
  if (buildType === "preview") copySafe(path.resolve("projects", item.id), target);
  else extractTag(item.tag, "projects/" + item.id, target);
  const manifestFile = path.join(target, "project.json");
  const manifest = readManifest(manifestFile);
  if (manifest.id !== item.id) throw new Error("Project ID mismatch: " + item.id);
  // The local Playwright fixture has no Cloudflare Turnstile verifier. Disable the
  // gate only in this generated local test artifact; Preview and Production builds
  // retain each project's declared protection setting.
  if (buildType === "preview" && process.env.PREVIEW_LOCAL === "1") {
    manifest.features = { ...(manifest.features ?? {}), turnstile: false };
    writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + "\n");
  }
  for (const pin of manifest.capabilities ?? []) registerPin(pin);
  projectEntries.push({ id: item.id, version: manifest.current_version, tag: item.tag ?? null });
}
const visiting = new Set();
const included = new Set();
function includeCapability(pin) {
  registerPin(pin);
  if (included.has(pin.id)) return;
  if (visiting.has(pin.id)) throw new Error("Capability dependency cycle includes " + pin.id);
  visiting.add(pin.id);
  const target = path.resolve("_src/capabilities", pin.id);
  mkdirSync(target, { recursive: true });
  if (buildType === "preview") {
    let hasReleaseTag = true;
    try { execFileSync("git", ["cat-file", "-e", pin.tag + ":capabilities/" + pin.id + "/capability.json"], { stdio: "ignore" }); }
    catch { hasReleaseTag = false; }
    if (hasReleaseTag) extractTag(pin.tag, "capabilities/" + pin.id, target);
    else {
      const localManifest = readManifest(path.join("capabilities", pin.id, "capability.json"));
      if (localManifest.version !== pin.version) throw new Error("Capability pin requires an immutable release tag: " + pin.tag);
      copySafe(path.resolve("capabilities", pin.id), target);
    }
  } else extractTag(pin.tag, "capabilities/" + pin.id, target);
  const manifest = readManifest(path.join(target, "capability.json"));
  if (manifest.id !== pin.id || manifest.version !== pin.version) throw new Error("Capability release manifest does not match pin: " + pin.id);
  for (const dependency of manifest.dependencies ?? []) includeCapability(dependency);
  visiting.delete(pin.id);
  included.add(pin.id);
}
for (const pin of [...requiredCapabilities.values()]) includeCapability(pin);
const capabilities = [...requiredCapabilities.values()].sort((a, b) => a.id.localeCompare(b.id));
const published = buildType === "preview"
  ? projectEntries.map(item => {
      const manifest = readManifest(path.join("_src/projects", item.id, "project.json"));
      return { project_id: item.id, version: item.version, tag: "project/" + item.id + "/v" + item.version, title: manifest.title, summary: manifest.summary, category: manifest.category, route_prefix: manifest.route_prefix ?? ("/projects/" + item.id) };
    })
  : portfolio.projects.filter(item => selected.some(project => project.id === item.project_id)).map(item => {
      const manifest = readManifest(path.join("_src/projects", item.project_id, "project.json"));
      return { ...item, route_prefix: manifest.route_prefix ?? ("/projects/" + item.project_id) };
    });
mkdirSync("_src/portfolio", { recursive: true });
writeFileSync("_src/selection.json", JSON.stringify({ schema_version: 1, build_type: buildType, projects: projectEntries, capabilities }, null, 2) + "\n");
writeFileSync("_src/portfolio/portfolio.json", JSON.stringify({ schema_version: 1, projects: published }, null, 2) + "\n");
console.log("Prepared " + projectEntries.length + " project(s) and " + capabilities.length + " pinned capability release(s) for " + buildType + ".");
