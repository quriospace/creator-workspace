import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { outputRoot, outputPaths, projectOutputPaths, workspaceRoot } from "../scripts/build-output-paths.mjs";
import { runtimeRegistryArgs } from "../scripts/project-worker-registry-args.mjs";

test("all workspace-generated artifacts share one canonical output root", () => {
  assert.equal(outputRoot, path.join(workspaceRoot, "_output"));
  for (const directory of [outputPaths.source, outputPaths.compiled, outputPaths.site, outputPaths.deployment]) {
    const relative = path.relative(outputRoot, directory);
    assert.ok(relative && !relative.startsWith("..") && !path.isAbsolute(relative), directory);
  }
  const project = projectOutputPaths("idea-garden");
  assert.equal(project.source, path.join(outputPaths.sourceProjects, "idea-garden"));
  assert.equal(project.compiled, path.join(outputPaths.compiledProjects, "idea-garden"));
  assert.equal(project.deployment, path.join(outputPaths.deployment, "idea-garden"));
});

test("project build scripts honor an explicit output directory and keep standalone dist defaults", () => {
  for (const file of ["projects/home/scripts/build.mjs", "projects/idea-garden/scripts/build.mjs", "starter/react-vite/scripts/build.mjs", "starter/static-site/scripts/build.mjs"]) {
    const source = readFileSync(new URL("../" + file, import.meta.url), "utf8");
    assert.match(source, /PROJECT_BUILD_OUTPUT_DIR/);
    assert.match(source, /PROJECT_BUILD_OUTPUT_DIR\s*\?\?\s*"dist"/);
  }
  for (const file of ["projects/idea-garden/vite.config.ts", "starter/react-vite/vite.config.ts"]) {
    assert.match(readFileSync(new URL("../" + file, import.meta.url), "utf8"), /PROJECT_BUILD_OUTPUT_DIR/);
  }
});

test("project builds write directly to canonical compiled output and Worker registry imports stay fixed", () => {
  const app = readFileSync(new URL("../scripts/build-project-app.mjs", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../scripts/build-project-worker.mjs", import.meta.url), "utf8");
  const projectWorker = readFileSync(new URL("../src/project-worker.ts", import.meta.url), "utf8");
  const siteWorker = readFileSync(new URL("../src/project-site-worker.ts", import.meta.url), "utf8");
  assert.match(app, /PROJECT_BUILD_OUTPUT_DIR/);
  assert.match(app, /outputPaths\.compiledProjects/);
  assert.match(app, /process\.argv\.includes\("--site"\)/);
  assert.match(worker, /runtimeRegistryArgs/);
  assert.match(worker, /projectOutputPaths\(projectId\)\.deployment/);
  assert.match(projectWorker, /\.\.\/_output\/source\/generated\/project-runtime-registry\.js/);
  assert.match(siteWorker, /\.\.\/_output\/source\/generated\/runtime-registry\.js/);
  assert.doesNotMatch(app + worker, /_src\/|_build\/|_site\/|_project-workers\//);
});

test("standalone Worker orchestration loads one project but passes the full prepared catalogue", () => {
  const args = runtimeRegistryArgs({
    root: workspaceRoot,
    projectId: "idea-garden",
    buildType: "preview",
    selection: { catalog_project_ids: ["home", "idea-garden"] },
    paths: outputPaths
  });
  const value = flag => args[args.indexOf(flag) + 1];
  assert.equal(value("--project-ids"), "idea-garden");
  assert.equal(value("--catalog-project-ids"), "home,idea-garden");
  assert.equal(value("--catalog-projects-dir"), path.relative(workspaceRoot, outputPaths.sourceCatalogProjects));
  assert.ok(args.includes("--standalone"));
  assert.throws(() => runtimeRegistryArgs({
    root: workspaceRoot, projectId: "idea-garden", buildType: "preview",
    selection: { catalog_project_ids: ["home"] }, paths: outputPaths
  }), /must uniquely include/);
});
