#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const validId = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const readJson = file => JSON.parse(readFileSync(file, "utf8"));

function parseArgs(values) {
  const options = { projectsDir: "_build/projects", projectIds: null, output: "src/generated/runtime-registry.ts" };
  for (let index = 0; index < values.length; index += 1) {
    if (values[index] === "--projects-dir") options.projectsDir = values[++index];
    else if (values[index] === "--project-ids") options.projectIds = (values[++index] ?? "").split(",").filter(Boolean);
    else if (values[index] === "--output") options.output = values[++index];
    else throw new Error("Unknown argument " + values[index]);
  }
  return options;
}

function importSpecifier(output, source) {
  let relative = path.relative(path.dirname(output), source).split(path.sep).join("/");
  if (!relative.startsWith(".")) relative = "./" + relative;
  return relative.replace(/\.tsx?$/, ".js");
}

export function generateRegistry({ root = process.cwd(), projectsDir = "_build/projects", projectIds = null, output = "src/generated/runtime-registry.ts" } = {}) {
  const capabilityRoot = path.join(root, "capabilities");
  const capabilities = new Map();
  for (const entry of readdirSync(capabilityRoot, { withFileTypes: true }).filter(item => item.isDirectory())) {
    const directory = path.join(capabilityRoot, entry.name);
    const manifestFile = path.join(directory, "capability.json");
    if (!existsSync(manifestFile)) throw new Error("Missing capability.json: " + entry.name);
    const manifest = readJson(manifestFile);
    if (manifest.schema_version !== 1 || !validId.test(manifest.id) || manifest.id !== entry.name ||
        !Array.isArray(manifest.dependencies) || new Set(manifest.dependencies).size !== manifest.dependencies.length) {
      throw new Error("Invalid capability manifest: " + entry.name);
    }
    for (const field of ["client_entry", "server_entry"]) {
      if (manifest[field] && !existsSync(path.join(directory, manifest[field]))) {
        throw new Error("Missing " + field + ": " + manifest.id);
      }
    }
    capabilities.set(manifest.id, { ...manifest, directory });
  }

  const visiting = new Set();
  const visited = new Set();
  function validateDependencyGraph(id) {
    const capability = capabilities.get(id);
    if (!capability) throw new Error("Missing capability dependency: " + id);
    if (visiting.has(id)) throw new Error("Capability dependency cycle: " + id);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dependencyId of capability.dependencies) {
      const dependency = capabilities.get(dependencyId);
      if (capability.server_entry && dependency && !dependency.server_entry) {
        throw new Error("Server capability cannot depend on client-only capability: " + dependencyId);
      }
      validateDependencyGraph(dependencyId);
    }
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of capabilities.keys()) validateDependencyGraph(id);

  const projectRoot = path.join(root, projectsDir);
  const ids = projectIds ?? readdirSync(projectRoot, { withFileTypes: true })
    .filter(entry => entry.isDirectory()).map(entry => entry.name);
  const projects = [];
  const activeServerCapabilities = new Set();
  const seen = new Set();

  function includeServerCapability(id) {
    const capability = capabilities.get(id);
    if (!capability) throw new Error("Unknown project capability: " + id);
    if (!capability.server_entry) throw new Error("Server capability dependency has no server entry: " + id);
    if (activeServerCapabilities.has(id)) return;
    activeServerCapabilities.add(id);
    for (const dependency of capability.dependencies) includeServerCapability(dependency);
  }

  for (const id of ids) {
    if (!validId.test(id) || seen.has(id)) throw new Error("Invalid or duplicate project ID: " + id);
    seen.add(id);
    const directory = path.join(projectRoot, id);
    const manifestFile = path.join(directory, "project.json");
    if (!existsSync(manifestFile)) throw new Error("Missing built project manifest: " + id);
    const manifest = readJson(manifestFile);
    if (manifest.schema_version !== 1 || manifest.id !== id) throw new Error("Project artifact manifest mismatch: " + id);
    const requested = manifest.capabilities ?? [];
    if (!Array.isArray(requested) || new Set(requested).size !== requested.length) throw new Error("Invalid project capabilities: " + id);
    for (const capabilityId of requested) {
      const capability = capabilities.get(capabilityId);
      if (!capability) throw new Error("Project " + id + " requests unknown capability " + capabilityId);
      if (capability.server_entry) includeServerCapability(capabilityId);
    }
    const serverFile = path.join(directory, "server.js");
    if (manifest.server_entry && !existsSync(serverFile)) throw new Error("Missing compiled project server artifact: " + id);
    projects.push({ id, serverFile: existsSync(serverFile) ? serverFile : null, capabilities: requested.filter(capabilityId => capabilities.get(capabilityId).server_entry) });
  }

  const outputFile = path.join(root, output);
  const imports = [];
  const capabilityModules = [];
  const projectModules = [];
  let index = 0;

  for (const id of [...activeServerCapabilities].sort()) {
    const capability = capabilities.get(id);
    const name = "capability" + index++;
    imports.push("import * as " + name + " from " + JSON.stringify(importSpecifier(outputFile, path.join(capability.directory, capability.server_entry))) + ";");
    capabilityModules.push("{ ... " + name + ".capability, dependencies: " + JSON.stringify(capability.dependencies) + " }");
  }

  index = 0;
  for (const project of projects.sort((left, right) => left.id.localeCompare(right.id))) {
    if (project.serverFile) {
      const name = "project" + index++;
      imports.push("import * as " + name + " from " + JSON.stringify(importSpecifier(outputFile, project.serverFile)) + ";");
      projectModules.push("{ ... " + name + ".project, capabilities: " + JSON.stringify(project.capabilities) + " }");
    } else {
      projectModules.push("{ kind: \"project\", id: " + JSON.stringify(project.id) + ", capabilities: " + JSON.stringify(project.capabilities) + ", routes: [] }");
    }
  }

  mkdirSync(path.dirname(outputFile), { recursive: true });
  writeFileSync(outputFile, [
    "// Generated from built project artifacts and capability manifests; do not edit.",
    ...imports,
    "",
    "export const capabilityModules = [" + capabilityModules.join(",") + "];",
    "export const projectModules = [" + projectModules.join(",") + "];",
    ""
  ].join(String.fromCharCode(10)));
  return { projectIds: ids, capabilityIds: [...activeServerCapabilities].sort(), projectModuleIds: projects.map(project => project.id), output: outputFile };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const result = generateRegistry(parseArgs(process.argv.slice(2)));
  console.log("Generated runtime for " + result.projectModuleIds.length + " built project artifact(s).");
}
