#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { assertUniqueProjectRoutes } from "./project-routes.mjs";

const read = file => JSON.parse(readFileSync(file, "utf8"));
const fail = message => { console.error("Validation failed: " + message); process.exit(1); };
const validId = value => typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
const validVersion = value => typeof value === "string" && /^\d+\.\d+\.\d+$/.test(value);
const pinIsValid = (pin, kind) => pin && validId(pin.id) && validVersion(pin.version) && pin.tag === kind + "/" + pin.id + "/v" + pin.version;

const registry = read("projects/index.json");
const capabilityRegistry = read("capabilities/index.json");
const portfolio = read("releases/portfolio.json");
const platformPackage = read("packages/platform/package.json");
if (platformPackage.name !== "@creator-workspace/platform" ||
    !platformPackage.exports?.["."]?.import ||
    !platformPackage.types ||
    !platformPackage.bin?.["creator-platform"] ||
    !existsSync("packages/platform/bin/platform.mjs") ||
    !existsSync("packages/platform/src/index.mjs") ||
    !existsSync("packages/platform/src/lifecycle.mjs") ||
    !existsSync("packages/platform/src/lifecycle-worker.mjs") ||
    !existsSync("packages/platform/src/providers/cloudflare.mjs") ||
    !existsSync("packages/platform/index.d.ts")) {
  fail("Platform package contract is incomplete.");
}
if (registry.schema_version !== 1 || !Array.isArray(registry.projects) ||
    capabilityRegistry.schema_version !== 1 || !Array.isArray(capabilityRegistry.capabilities) ||
    portfolio.schema_version !== 1 || !Array.isArray(portfolio.projects)) fail("Invalid workspace manifests.");

const registeredCapabilities = new Map();
for (const item of capabilityRegistry.capabilities) {
  if (!validId(item.id) || registeredCapabilities.has(item.id) || !validVersion(item.version) || !item.summary) {
    fail("Invalid or duplicate capability registry entry: " + item.id);
  }
  registeredCapabilities.set(item.id, item);
}
const capabilities = new Map();
for (const entry of readdirSync("capabilities", { withFileTypes: true }).filter(item => item.isDirectory())) {
  if (!registeredCapabilities.has(entry.name)) fail("Unregistered capability directory: " + entry.name);
  const file = path.join("capabilities", entry.name, "capability.json");
  if (!existsSync(file)) fail("Missing capability manifest " + entry.name);
  const manifest = read(file);
  const registryEntry = registeredCapabilities.get(entry.name);
  if (manifest.schema_version !== 1 || !validId(manifest.id) || manifest.id !== entry.name ||
      !validVersion(manifest.version) || !manifest.summary || !Array.isArray(manifest.dependencies) ||
      registryEntry.version !== manifest.version || registryEntry.summary !== manifest.summary) {
    fail("Capability registry/manifest mismatch: " + entry.name);
  }
  for (const field of ["client_entry", "server_entry"]) {
    if (manifest[field] && !existsSync(path.join("capabilities", entry.name, manifest[field]))) fail("Missing " + field + " for " + entry.name);
  }
  const dependencyIds = new Set();
  for (const dependency of manifest.dependencies) {
    if (!pinIsValid(dependency, "capability") || dependencyIds.has(dependency.id)) fail("Invalid or duplicate capability dependency in " + entry.name);
    dependencyIds.add(dependency.id);
  }
  const packageFile = path.join("capabilities", entry.name, "package.json");
  if (existsSync(packageFile)) {
    const pkg = read(packageFile);
    if (pkg.version !== manifest.version) fail("Capability package version mismatch for " + entry.name);
    if (manifest.client_package && pkg.name !== manifest.client_package) fail("Capability client package name mismatch for " + entry.name);
  } else if (manifest.client_package) fail("Missing client package for " + entry.name);
  const request = "releases/requests/capability-" + entry.name + "-v" + manifest.version + ".json";
  const tag = "capability/" + entry.name + "/v" + manifest.version;
  if (existsSync(request)) {
    const release = read(request);
    if (release.kind !== "capability" || release.capability_id !== entry.name || release.version !== manifest.version) fail("Invalid capability release request " + request);
  } else {
    try { execFileSync("git", ["cat-file", "-e", tag + ":capabilities/" + entry.name + "/capability.json"], { stdio: "ignore" }); }
    catch { fail("Missing capability release tag and request: " + tag); }
  }
  capabilities.set(manifest.id, manifest);
}
function resolvePinnedCapability(pin) {
  if (!pinIsValid(pin, "capability")) fail("Invalid pinned capability: " + JSON.stringify(pin));
  const current = capabilities.get(pin.id);
  if (current && current.version === pin.version) return current;
  try {
    const raw = execFileSync("git", ["show", pin.tag + ":capabilities/" + pin.id + "/capability.json"], { encoding: "utf8" });
    const manifest = JSON.parse(raw);
    if (manifest.schema_version !== 1 || manifest.id !== pin.id || manifest.version !== pin.version || !Array.isArray(manifest.dependencies)) {
      fail("Pinned capability tag contains a mismatched manifest: " + pin.tag);
    }
    return manifest;
  } catch {
    fail("Pinned capability release is unavailable: " + pin.tag);
  }
}
function assertReleaseSourceUnchanged(tag, directory, label, documentationFiles = []) {
  try { execFileSync("git", ["rev-parse", "--verify", "refs/tags/" + tag], { stdio: "ignore" }); }
  catch { return; }
  const excluded = documentationFiles.map(file => ":(exclude)" + directory + "/" + file);
  try { execFileSync("git", ["diff", "--quiet", tag, "--", directory, ...excluded], { stdio: "ignore" }); }
  catch (error) {
    if (error.status === 1) fail(label + " build source changed without a version bump: " + tag);
    throw error;
  }
}
const visitingCapabilities = new Set();
const visitedCapabilities = new Set();
function validateCapabilityGraph(pin) {
  const key = pin.id + "@" + pin.version;
  const manifest = resolvePinnedCapability(pin);
  if (visitingCapabilities.has(key)) fail("Capability dependency cycle includes " + key);
  if (visitedCapabilities.has(key)) return;
  visitingCapabilities.add(key);
  for (const dependency of manifest.dependencies) {
    const dependencyManifest = resolvePinnedCapability(dependency);
    if (manifest.server_entry && !dependencyManifest.server_entry) fail("Server capability cannot depend on client-only capability: " + dependency.id);
    validateCapabilityGraph(dependency);
  }
  visitingCapabilities.delete(key);
  visitedCapabilities.add(key);
}
for (const [id, manifest] of capabilities) {
  const pin = { id, version: manifest.version, tag: "capability/" + id + "/v" + manifest.version };
  validateCapabilityGraph(pin);
  assertReleaseSourceUnchanged(pin.tag, "capabilities/" + id, "Capability", ["README.md", "CHANGELOG.md"]);
}
for (const id of registeredCapabilities.keys()) if (!capabilities.has(id)) fail("Capability registry entry has no source directory: " + id);

const seenProjects = new Set();
for (const item of registry.projects) {
  if (!validId(item.id) || seenProjects.has(item.id)) fail("Invalid project ID " + item.id);
  seenProjects.add(item.id);
  const directory = path.join("projects", item.id);
  const required = ["project.json", "README.md", "PROGRESS.md", "CHANGELOG.md", "BROWSER_VERIFICATION.md", "package.json", "scripts/build.mjs", "index.html"];
  const project = read(path.join(directory, "project.json"));
  if (!["react-vite", "static-site"].includes(project.framework)) fail("Unsupported or missing framework for " + item.id);
  const react = project.framework === "react-vite";
  required.push(...(react
    ? ["vite.config.ts", "src/main.tsx", "src/App.tsx", "src/styles.css", "tsconfig.json"]
    : ["styles.css", "app.js"]));
  for (const file of required) if (!existsSync(path.join(directory, file))) fail(directory + " missing " + file);
  if (project.id !== item.id || !validVersion(project.current_version) || project.title !== item.title ||
      project.current_version !== item.current_version || !["idea", "experiment", "building", "paused", "released"].includes(project.status)) {
    fail("Project metadata mismatch " + item.id);
  }
  const packageManifest = read(path.join(directory, "package.json"));
  if (packageManifest.creatorPlatform?.lifecycle) {
    const lifecyclePath = packageManifest.creatorPlatform.lifecycle;
    if (packageManifest.version !== project.current_version ||
        typeof lifecyclePath !== "string" ||
        !lifecyclePath.startsWith("./") ||
        !existsSync(path.join(directory, lifecyclePath)) ||
        project.server_entry ||
        (project.capabilities?.length ?? 0) > 0) {
      fail("Platform-managed application package contract is invalid: " + item.id);
    }
  } else {
    assertReleaseSourceUnchanged("project/" + item.id + "/v" + project.current_version, directory, "Project", ["README.md", "PROGRESS.md", "CHANGELOG.md", "BROWSER_VERIFICATION.md"]);
  }
  const hasPackage = existsSync(path.join(directory, "package.json"));
  const pkg = hasPackage ? read(path.join(directory, "package.json")) : {};
  if (!hasPackage || !pkg.scripts?.build) fail(item.id + " must own its package manifest and build command.");
  if (react && (!pkg.scripts?.typecheck || !existsSync(path.join(directory, "scripts/build.mjs")))) fail(item.id + " must own its typecheck and build script.");
  if (project.server_entry && (!hasPackage || !existsSync(path.join(directory, project.server_entry)))) fail(item.id + " missing project-owned server entry or build environment.");
  const requested = project.capabilities ?? [];
  if (!Array.isArray(requested)) fail("Project capabilities must be an array: " + item.id);
  const ids = new Set();
  for (const pin of requested) {
    if (!pinIsValid(pin, "capability") || ids.has(pin.id)) fail("Invalid or duplicate capability pin in " + item.id);
    ids.add(pin.id);
    const capability = resolvePinnedCapability(pin);
    validateCapabilityGraph(pin);
    if (!react && (capability.client_package || Object.keys(capability.client_dependencies ?? {}).length)) fail("Static-site project cannot consume client capability dependencies: " + item.id);
    for (const [name, version] of Object.entries(capability.client_dependencies ?? {})) {
      if (pkg.dependencies?.[name] !== version) fail(item.id + " must declare " + name + " for capability " + pin.id);
    }
  }
}
const routeFor = id => { const manifest = read(path.join("projects", id, "project.json")); return { id, route: manifest.route_prefix ?? "/projects/" + id }; };
assertUniqueProjectRoutes(registry.projects.map(item => routeFor(item.id)), "Preview project selection");
const selected = new Set();
for (const project of portfolio.projects) {
  if (!validId(project.project_id) || !seenProjects.has(project.project_id) || selected.has(project.project_id) ||
      !validVersion(project.version) || project.tag !== "project/" + project.project_id + "/v" + project.version) fail("Invalid portfolio entry.");
  selected.add(project.project_id);
  assertReleaseSourceUnchanged(project.tag, "projects/" + project.project_id, "Project", ["README.md", "PROGRESS.md", "CHANGELOG.md", "BROWSER_VERIFICATION.md"]);
  try { execFileSync("git", ["cat-file", "-e", project.tag + ":projects/" + project.project_id + "/index.html"], { stdio: "ignore" }); }
  catch {
    const request = "releases/requests/" + project.project_id + "-v" + project.version + ".json";
    if (!existsSync(request)) fail("Missing project tag and release request " + project.tag);
    const release = read(request);
    if (release.kind !== "project" || release.project_id !== project.project_id || release.version !== project.version || release.publish !== true) fail("Invalid project release request " + request);
  }
}
for (const entry of readdirSync("projects", { withFileTypes: true }).filter(item => item.isDirectory() && item.name !== "_template")) {
  if (!seenProjects.has(entry.name)) fail("Unregistered project " + entry.name);
}
assertUniqueProjectRoutes(portfolio.projects.map(item => routeFor(item.project_id)), "Production project selection");
console.log("Workspace valid: " + registry.projects.length + " projects, " + capabilities.size + " capabilities, " + portfolio.projects.length + " published projects.");
