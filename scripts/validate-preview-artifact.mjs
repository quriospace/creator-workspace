#!/usr/bin/env node
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { assertUniqueProjectRoutes, normalizeProjectRoute } from "./project-routes.mjs";
import { outputPaths } from "./build-output-paths.mjs";

const root = path.resolve(process.argv[2] ?? outputPaths.site);
const fail = message => { console.error("Site artifact validation failed: " + message); process.exit(1); };
const required = relative => {
  const file = path.join(root, relative);
  if (!existsSync(file) || !lstatSync(file).isFile()) fail("Missing " + relative);
  return file;
};
const blocked = new Set([".git", "node_modules", ".wrangler", ".dev.vars", ".npmrc", ".netrc", ".aws", ".ssh", "_routes.json", "credentials", "credentials.json", "secrets.json", "token.json"]);

function inspect(dir) {
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    const stat = lstatSync(file);
    const lower = name.toLowerCase();
    if (blocked.has(lower) || lower === ".env" || lower.startsWith(".env.") || /\.(pem|key|p12|pfx)$/i.test(name)) fail("Forbidden " + file);
    if (stat.isSymbolicLink()) fail("Symlink " + file);
    if (stat.isDirectory()) inspect(file);
    else if (!stat.isFile()) fail("Unsupported " + file);
  }
}

function collectProjectManifests(directory, found = new Map()) {
  for (const name of readdirSync(directory)) {
    const file = path.join(directory, name);
    const stat = lstatSync(file);
    if (stat.isDirectory()) {
      if (!blocked.has(name.toLowerCase()) && !name.startsWith(".")) collectProjectManifests(file, found);
    } else if (stat.isFile() && name === "project.json") {
      const manifest = JSON.parse(readFileSync(file, "utf8"));
      if (typeof manifest.id === "string") {
        if (found.has(manifest.id)) fail("Duplicate public project manifest: " + manifest.id);
        found.set(manifest.id, { file, manifest });
      }
    }
  }
  return found;
}

if (existsSync(path.join(root, "capabilities"))) fail("Capability source/build files must not be public assets");
const worker = required("_worker.js");
if (statSync(worker).size < 100) fail("Worker bundle too small");
const assetsIgnore = readFileSync(required(".assetsignore"), "utf8").trim().split(/\r?\n/);
if (!assetsIgnore.includes("_worker.js")) fail("Worker entrypoint must be excluded from static assets");
const portfolio = JSON.parse(readFileSync(required("portfolio/portfolio.json"), "utf8"));
if (portfolio.schema_version !== 1 || !Array.isArray(portfolio.projects)) fail("Invalid portfolio manifest");

const manifests = collectProjectManifests(root);
const selected = [];
for (const project of portfolio.projects) {
  const id = project.project_id;
  if (typeof id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) ||
      project.tag !== "project/" + id + "/v" + project.version) fail("Invalid project entry");
  const entry = manifests.get(id);
  if (!entry) fail("Missing public project manifest: " + id);
  let route;
  try {
    route = normalizeProjectRoute(entry.manifest.route_prefix ?? ("/projects/" + id));
  } catch (error) {
    fail("Invalid route prefix for " + id + ": " + error.message);
  }
  selected.push({ id, route, file: entry.file });
}
assertUniqueProjectRoutes(selected, "Published projects");
if (manifests.size !== selected.length) fail("Project output does not match selected portfolio manifest");

const expectedProjectDirs = new Set();
for (const project of selected) {
  const base = project.route === "/" ? "" : project.route.slice(1);
  const publicDir = path.join(root, base);
  const manifestFile = path.join(publicDir, "project.json");
  if (path.resolve(project.file) !== path.resolve(manifestFile)) fail("Project route manifest mismatch: " + project.id);
  const manifest = JSON.parse(readFileSync(required(path.join(base, "project.json")), "utf8"));
  if (manifest.id !== project.id || normalizeProjectRoute(manifest.route_prefix ?? ("/projects/" + project.id)) !== project.route) {
    fail("Project route manifest mismatch: " + project.id);
  }
  required(path.join(base, "index.html"));
  if (existsSync(path.join(publicDir, "server.js"))) fail("Compiled project server module must not be public: " + project.id);
  if (project.route.startsWith("/projects/")) expectedProjectDirs.add(project.route.slice("/projects/".length).split("/")[0]);
}
const projectDir = path.join(root, "projects");
const actual = existsSync(projectDir) ? readdirSync(projectDir).sort() : [];
if (JSON.stringify(actual) !== JSON.stringify([...expectedProjectDirs].sort())) fail("Project output does not match selected portfolio manifest");
inspect(root);
console.log("Site artifact valid.");
