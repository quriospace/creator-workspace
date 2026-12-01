#!/usr/bin/env node
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "_site");
const fail = message => {
  console.error("Preview artifact validation failed: " + message);
  process.exit(1);
};
const requireFile = relative => {
  const file = path.join(root, relative);
  if (!existsSync(file) || !lstatSync(file).isFile()) fail("Missing required file: " + relative);
  return file;
};

const blockedNames = new Set([
  ".git", "node_modules", ".wrangler", ".dev.vars", ".npmrc", ".netrc", ".aws", ".ssh",
  "_worker.js", "_routes.json", ".ds_store", "thumbs.db", "id_rsa", "id_ed25519",
  "credentials", "credentials.json", "secrets.json", "token.json"
]);
function isBlockedName(name) {
  const lower = name.toLowerCase();
  return blockedNames.has(lower) ||
    lower === ".env" ||
    lower.startsWith(".env.") ||
    /\.(pem|key|p12|pfx)$/i.test(name);
}
function inspectDirectory(directory, relative = "") {
  for (const name of readdirSync(directory)) {
    if (isBlockedName(name)) fail("Forbidden file or directory in artifact: " + path.join(relative, name));
    const absolute = path.join(directory, name);
    const childRelative = path.join(relative, name);
    const info = lstatSync(absolute);
    if (info.isSymbolicLink()) fail("Symbolic links are not allowed: " + childRelative);
    if (info.isDirectory()) inspectDirectory(absolute, childRelative);
    else if (!info.isFile()) fail("Unsupported filesystem entry: " + childRelative);
  }
}

requireFile("index.html");
const manifest = JSON.parse(readFileSync(requireFile("portfolio/portfolio.json"), "utf8"));
if (manifest.schema_version !== 1 || !Array.isArray(manifest.projects) || Object.keys(manifest).some(key => !["schema_version", "projects"].includes(key))) fail("Invalid portfolio manifest.");
const profile = JSON.parse(readFileSync(requireFile("creator/profile.json"), "utf8"));

const expectedProfile = {
  schema_version: 1,
  display_name: "Your name",
  tagline: "A collection of projects, experiments and ideas — made one curious step at a time.",
  bio: "This space is for trying ideas, learning by doing and turning small sparks of curiosity into things you can explore.",
  location: ""
};
if (JSON.stringify(profile) !== JSON.stringify(expectedProfile)) {
  fail("Preview creator profile must contain only the approved synthetic defaults.");
}

const selected = [];
for (const item of manifest.projects) {
  if (!item || typeof item !== "object") fail("Portfolio entries must be objects.");
  const allowed = new Set(["project_id", "version", "tag", "title", "summary", "category", "featured"]);
  if (Object.keys(item).some(key => !allowed.has(key))) fail("Unexpected portfolio field.");
  const id = item.project_id;
  if (typeof id !== "string" || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) fail("Invalid project ID.");
  if (selected.includes(id)) fail("Duplicate project selection: " + id);
  if (typeof item.version !== "string" || !/^\d+\.\d+\.\d+$/.test(item.version)) fail("Invalid project version: " + id);
  if (item.tag !== "project/" + id + "/v" + item.version) fail("Invalid release tag: " + id);
  for (const key of ["title", "summary", "category"]) {
    if (typeof item[key] !== "string" || !item[key].trim()) fail("Missing " + key + " for " + id);
  }
  if (item.featured !== undefined && typeof item.featured !== "boolean") fail("Invalid featured flag: " + id);
  requireFile(path.join("projects", id, "index.html"));
  selected.push(id);
}

const projectRoot = path.join(root, "projects");
const projectEntries = existsSync(projectRoot) ? readdirSync(projectRoot) : [];
if (projectEntries.some(name => !lstatSync(path.join(projectRoot, name)).isDirectory())) {
  fail("The projects directory may contain only selected project directories.");
}
const actualProjects = projectEntries.sort();
if (JSON.stringify(actualProjects) !== JSON.stringify([...selected].sort())) {
  fail("Preview must contain exactly the projects selected by portfolio/portfolio.json.");
}

const creatorEntries = readdirSync(path.join(root, "creator")).sort();
if (JSON.stringify(creatorEntries) !== JSON.stringify(["profile.json"])) {
  fail("Preview may contain only the generated synthetic creator/profile.json.");
}

inspectDirectory(root);
console.log("Preview artifact validated: synthetic creator profile and " + selected.length + " selected project(s).");
