#!/usr/bin/env node
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? "_site");
const fail = message => {
  console.error("Preview artifact validation failed: " + message);
  process.exit(1);
};
const requiredFile = relative => {
  const file = path.join(root, relative);
  if (!existsSync(file) || !lstatSync(file).isFile()) fail("Missing " + relative);
  return file;
};
const blocked = new Set([".git", "node_modules", ".wrangler", ".dev.vars", ".npmrc", ".netrc", ".aws", ".ssh", "_routes.json", "credentials", "credentials.json", "secrets.json", "token.json"]);

function inspect(directory) {
  for (const name of readdirSync(directory)) {
    const file = path.join(directory, name);
    const stat = lstatSync(file);
    const lower = name.toLowerCase();
    if (blocked.has(lower) || lower === ".env" || lower.startsWith(".env.") || /\.(pem|key|p12|pfx)$/i.test(name)) fail("Forbidden " + file);
    if (stat.isSymbolicLink()) fail("Symlink " + file);
    if (stat.isDirectory()) inspect(file);
    else if (!stat.isFile()) fail("Unsupported " + file);
  }
}

requiredFile("index.html");
const worker = requiredFile("_worker.js");
if (statSync(worker).size < 100) fail("Worker bundle too small");
const portfolio = JSON.parse(readFileSync(requiredFile("portfolio/portfolio.json"), "utf8"));
const profile = JSON.parse(readFileSync(requiredFile("creator/profile.json"), "utf8"));
const expectedProfile = JSON.parse(readFileSync(new URL("../creator/profile.defaults.json", import.meta.url), "utf8"));
if (portfolio.schema_version !== 1 || !Array.isArray(portfolio.projects) || JSON.stringify(profile) !== JSON.stringify(expectedProfile)) fail("Invalid portfolio/profile");

const ids = [];
for (const project of portfolio.projects) {
  const id = project.project_id;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || ids.includes(id) || project.tag !== "project/" + id + "/v" + project.version) fail("Invalid project entry");
  requiredFile(path.join("projects", id, "index.html"));
  requiredFile(path.join("projects", id, "project.json"));
  if (existsSync(path.join(root, "projects", id, "server"))) fail("Project server source must not be public: " + id);
  if (existsSync(path.join(root, "projects", id, "server.js"))) fail("Compiled project server module must not be public: " + id);
  ids.push(id);
}
const projectEntries = readdirSync(path.join(root, "projects"));
if (JSON.stringify(projectEntries.sort()) !== JSON.stringify([...ids].sort())) fail("Project output does not match portfolio manifest");
if (JSON.stringify(readdirSync(path.join(root, "creator")).sort()) !== JSON.stringify(["profile.json"])) fail("Unexpected creator data");
inspect(root);
console.log("Preview artifact valid.");
