#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPreview } from "@creator-workspace/platform/deployment/preview";
import { buildProduction } from "@creator-workspace/platform/deployment/production";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [buildType, projectId] = process.argv.slice(2);
if (!["preview", "production"].includes(buildType) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(projectId ?? "")) {
  throw new Error("Usage: build-project-deployment.mjs <preview|production> <project-id>.");
}
const run = (script, args) => execFileSync(process.execPath, [path.join(root, script), ...args], { cwd: root, stdio: "inherit" });
run("scripts/validate-workspace.mjs", []);
run("scripts/prepare-project-sources.mjs", [buildType, projectId]);
run("scripts/build-capabilities.mjs", []);
run("scripts/build-project.mjs", [buildType]);
run("scripts/generate-runtime-registry.mjs", ["--projects-dir", "_build/projects", "--capabilities-dir", "_build/capabilities", "--project-ids", projectId, "--catalog-project-ids", projectId, "--build-type", buildType, "--output", "src/generated/project-runtime-registry.ts", "--standalone"]);
const selection = JSON.parse(readFileSync(path.join(root, "_src/selection.json"), "utf8"));
if (selection.projects.length !== 1 || selection.projects[0].id !== projectId || selection.build_type !== buildType) throw new Error("Prepared build selection does not match requested project.");
const registry = path.join(root, "src/generated/project-runtime-registry.ts");
const worker = path.join(root, "src/project-worker.ts");
if (!existsSync(registry) || !existsSync(worker)) throw new Error("Standalone Worker inputs are incomplete.");
const outputDir = path.join(root, "_project-workers", projectId);
const config = {
  projectId, buildType,
  projectArtifactDir: path.join(root, "_build/projects", projectId),
  projectSourceDir: path.join(root, "_src/projects", projectId),
  workerEntryPoint: worker,
  workingDirectory: root,
  outputDir,
  protectedPaths: ["src", "scripts", "projects", "packages", "starter", "capabilities", "_src", "_build", "node_modules", ".github", "governance", "tests", "releases", "platform"].map(item => path.join(root, item))
};
if (buildType === "preview") await buildPreview(config); else await buildProduction(config);
console.log("Completed one-project " + buildType + " build: " + projectId);
