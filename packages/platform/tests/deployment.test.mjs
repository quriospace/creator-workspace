import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const readJson = path => JSON.parse(readFileSync(new URL("../../../" + path, import.meta.url), "utf8"));
const platform = readJson("packages/platform/package.json");
const preview = await import("../src/deployment/preview.mjs");
const production = await import("../src/deployment/production.mjs");
const internal = await import("../src/internal/deploy.mjs");

const expectedBins = [
  "platform:build:preview",
  "platform:build:production",
  "platform:deploy:preview",
  "platform:deploy:production",
  "platform:delete:preview"
];

test("platform package is private, unpublished, and exposes consistently named CLI commands", () => {
  assert.equal(platform.name, "@creator-workspace/platform");
  assert.equal(platform.private, true);
  assert.equal(platform.publishConfig, undefined);
  assert.deepEqual(Object.keys(platform.bin).sort(), [...expectedBins].sort());
  for (const target of Object.values(platform.bin)) {
    assert.ok(existsSync(new URL("../" + target, import.meta.url)), target);
  }
});

test("Preview and Production expose distinct project Worker APIs", () => {
  assert.deepEqual(Object.keys(preview).sort(), ["buildPreview", "deletePreview", "deployPreview"]);
  assert.deepEqual(Object.keys(production).sort(), ["buildProduction", "deployProduction"]);
  assert.deepEqual(Object.keys(internal).sort(), ["buildPreviewArtifact", "buildProductionArtifact", "deletePreviewArtifact", "deployPreviewArtifact", "deployProductionArtifact"]);
  assert.ok(platform.exports["./deployment/preview"]);
  assert.ok(platform.exports["./deployment/production"]);
  assert.equal(platform.exports["./deployment"], undefined);
});

test("projects and starters map their project commands to the platform command prefix", () => {
  for (const file of ["projects/home/package.json", "projects/idea-garden/package.json", "starter/react-vite/package.json", "starter/static-site/package.json"]) {
    const pkg = readJson(file);
    assert.equal(pkg.scripts["build:preview"], "platform:build:preview", file);
    assert.equal(pkg.scripts["build:production"], "platform:build:production", file);
    assert.equal(pkg.scripts["deploy:preview"], "platform:deploy:preview", file);
    assert.equal(pkg.scripts["deploy:production"], "platform:deploy:production", file);
    assert.equal(pkg.devDependencies?.["@creator-workspace/platform"], undefined);
  }
});

test("project source preparation and Worker assembly enforce one selected project", () => {
  const prep = readFileSync(new URL("../../../scripts/prepare-project-sources.mjs", import.meta.url), "utf8");
  assert.match(prep, /<preview\|production> <project-id>/);
  assert.match(prep, /available\.find\(item => item\.id === selectedProjectId\)/);
  assert.doesNotMatch(prep, /selectedProjectId\s*\?\s*available/);
  const appBuilder = readFileSync(new URL("../../../scripts/build-project.mjs", import.meta.url), "utf8");
  assert.match(appBuilder, /selection\.projects\.length!==1/);
  const workerBuilder = readFileSync(new URL("../scripts/build-project-worker.mjs", import.meta.url), "utf8");
  assert.match(workerBuilder, /selection\.projects\.length !== 1/);
  assert.doesNotMatch(workerBuilder, /for\s*\(const item of selection\.projects\)/);
  assert.equal(existsSync(new URL("../../../scripts/build-project-workers.mjs", import.meta.url)), false);
  assert.equal(existsSync(new URL("../../../scripts/build-deployment.mjs", import.meta.url)), false);
});
