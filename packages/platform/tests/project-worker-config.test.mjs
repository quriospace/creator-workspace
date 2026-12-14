import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL("../../../" + path, import.meta.url), "utf8");
const config = path => JSON.parse(read(path));
const baseKeys = ["$schema", "name", "main", "compatibility_date", "workers_dev", "previews", "assets"];
const expectedAssets = {
  directory: "./assets",
  binding: "ASSETS",
  not_found_handling: "404-page",
  run_worker_first: ["/*"]
};

function assertProjectConfig(id, productionPath, previewPath, usesAi) {
  const production = config(productionPath);
  const preview = config(previewPath);
  for (const [mode, value] of [["Production", production], ["Preview", preview]]) {
    assert.deepEqual(Object.keys(value).sort(), [...baseKeys].sort(), id + " " + mode + " config must not grow undeclared bindings.");
    assert.equal(value.name, id);
    assert.equal(value.main, "./_worker.js");
    assert.match(value.compatibility_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(value.workers_dev, true);
    assert.deepEqual(value.assets, expectedAssets);
  }
  assert.deepEqual(production.previews, {});
  assert.deepEqual(preview.previews, usesAi ? {
    ai: { binding: "AI" },
    vars: { AI_ENABLED: "true", AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast" }
  } : {});
}

test("each project owns static Preview and Production Worker configs", () => {
  assertProjectConfig("home", "projects/home/wrangler.jsonc", "projects/home/wrangler.preview.jsonc", false);
  assertProjectConfig("idea-garden", "projects/idea-garden/wrangler.jsonc", "projects/idea-garden/wrangler.preview.jsonc", true);
});

test("both project starters scaffold static project-owned Worker configs", () => {
  for (const starter of ["react-vite", "static-site"]) {
    const production = config("starter/" + starter + "/wrangler.jsonc");
    const preview = config("starter/" + starter + "/wrangler.preview.jsonc");
    assert.equal(production.name, "{{PROJECT_ID}}");
    assert.equal(preview.name, "{{PROJECT_ID}}");
    assert.deepEqual(production.previews, {});
    assert.deepEqual(preview.previews, {});
  }
});

test("the project deployment builder copies checked-in configs and does not generate them", () => {
  const builder = read("packages/platform/scripts/build-project-worker.mjs");
  assert.match(builder, /_src\/projects/);
  assert.match(builder, /wrangler\.jsonc/);
  assert.match(builder, /wrangler\.preview\.jsonc/);
  assert.doesNotMatch(builder, /projectWorkerConfig|project-worker-config/);
  assert.equal(existsSync(new URL("../../../scripts/project-worker-config.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../../../scripts/build-project-workers.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../../../scripts/build-deployment.mjs", import.meta.url)), false);
});

test("trusted artifact validation enforces project identity and environment-specific binding allowlists", () => {
  const validator = read("packages/platform/scripts/validate-project-worker-artifact.mjs");
  assert.match(validator, /config\.name !== id/);
  assert.match(validator, /expectedPreviewBindings/);
  assert.match(validator, /usesAi/);
  assert.match(validator, /Object\.keys\(config\)\.sort\(\)/);
  assert.match(validator, /assert\.deepStrictEqual\(config\.previews/);
  assert.doesNotMatch(validator, /project-worker-config/);
});

test("all project deployment source preparation and build entrypoints require one project", () => {
  const prepare = read("scripts/prepare-project-sources.mjs");
  const appBuilder = read("scripts/build-project.mjs");
  const workerBuilder = read("packages/platform/scripts/build-project-worker.mjs");
  const siteBuilder = read("scripts/build-site.sh");
  const runtimeBuilder = read("scripts/build-runtime.sh");
  assert.match(siteBuilder, /prepare-project-sources\.mjs "\$build_type" "\$project_id"/);
  assert.match(runtimeBuilder, /ids\.length!==1/);
  assert.match(runtimeBuilder, /built_project_id.*project_id/);
  assert.match(prepare, /<preview\|production> <project-id>/);
  assert.match(prepare, /available\.find\(item => item\.id === selectedProjectId\)/);
  assert.match(appBuilder, /selection\.projects\.length!==1/);
  assert.match(workerBuilder, /selection\.projects\.length !== 1/);
  assert.match(workerBuilder, /src\/single-project-worker\.ts/);
  assert.doesNotMatch(workerBuilder, /for\s*\(const item of selection\.projects\)/);
});
