#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPreview } from "@creator-workspace/platform/deployment/preview";
import { buildProduction } from "@creator-workspace/platform/deployment/production";
import { outputRoot, outputPaths, projectOutputPaths } from "./build-output-paths.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [buildType, projectId] = process.argv.slice(2);
if (!["preview", "production"].includes(buildType) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(projectId ?? "")) {
  throw new Error("Usage: build-project-worker.mjs <preview|production> <project-id>.");
}
const run = (script, args) => execFileSync(process.execPath, [path.join(root, script), ...args], { cwd: root, stdio: "inherit" });
run("scripts/validate-workspace.mjs", []);
rmSync(outputRoot, { recursive: true, force: true });
for (const directory of [outputPaths.source, outputPaths.compiled, outputPaths.site, outputPaths.deployment]) mkdirSync(directory, { recursive: true });
run("scripts/prepare-project-sources.mjs", [buildType, projectId]);
run("scripts/build-capabilities.mjs", []);
run("scripts/build-project-app.mjs", [buildType]);
run("scripts/generate-runtime-registry.mjs", ["--projects-dir", path.relative(root, outputPaths.compiledProjects), "--capabilities-dir", path.relative(root, outputPaths.compiledCapabilities), "--project-ids", projectId, "--catalog-project-ids", projectId, "--build-type", buildType, "--output", path.relative(root, outputPaths.registry), "--standalone"]);
const selection = JSON.parse(readFileSync(path.join(outputPaths.source, "selection.json"), "utf8"));
if (selection.projects.length !== 1 || selection.projects[0].id !== projectId || selection.build_type !== buildType) throw new Error("Prepared build selection does not match requested project.");
const registry = outputPaths.registry;
const worker = path.join(root, "src/project-worker.ts");
if (!existsSync(registry) || !existsSync(worker)) throw new Error("Standalone Worker inputs are incomplete.");
const outputDir = projectOutputPaths(projectId).deployment;
const config = {
  projectId, buildType,
  projectArtifactDir: projectOutputPaths(projectId).compiled,
  projectSourceDir: projectOutputPaths(projectId).source,
  workerEntryPoint: worker,
  workingDirectory: root,
  outputDir,
  protectedPaths: ["src", "scripts", "projects", "packages", "starter", "capabilities", "node_modules", ".github", "governance", "tests", "releases", "platform", path.relative(root, outputPaths.source), path.relative(root, outputPaths.compiled), path.relative(root, outputPaths.site)].map(item => path.join(root, item))
};
if (buildType === "preview") await buildPreview(config); else await buildProduction(config);
console.log("Completed one-project " + buildType + " build: " + projectId);
