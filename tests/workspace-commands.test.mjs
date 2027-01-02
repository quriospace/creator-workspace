import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFile(path.join(root, file), "utf8");

test("root operational npm scripts delegate directly to the platform CLI", async () => {
  const manifest = JSON.parse(await read("package.json"));
  assert.equal(manifest.scripts.cw, "node node_modules/@creator-workspace/platform-cli/bin/cw.mjs");
  assert.equal(manifest.scripts.clean, "npm run cw -- clean");
  assert.equal(manifest.scripts.validate, "npm run cw -- validate workspaces --output-dir .output");
  assert.equal(manifest.scripts.inspect, "npm run cw -- inspect");
  assert.equal(Object.hasOwn(manifest.scripts, "command"), false);
  for (const app of ["idea-garden", "identity-hub"]) {
    assert.equal(manifest.scripts["deploy:" + app],
      "npm run cw -- workflow deploy --app " + app + " --profile preview --env-file-if-present .env.preview --output-dir .output");
    assert.equal(manifest.scripts["deploy:" + app + ":dry-run"], "npm run deploy:" + app + " -- --dry-run");
  }
  for (const file of [
    "scripts/validate.mjs", "scripts/deploy.mjs", "scripts/sequence-runner.mjs",
    "scripts/command-options.mjs", "scripts/npm-runner.mjs", "scripts/clean.mjs"
  ]) {
    await assert.rejects(read(file), { code: "ENOENT" });
  }
});

test("root does not retain local command implementation modules", async () => {
  await assert.rejects(readdir(path.join(root, "scripts")), { code: "ENOENT" });
});

test("Preview environment template and ignore rules agree", async () => {
  const sample = await read(".env.sample");
  const ignore = (await read(".gitignore")).split(/\r?\n/).filter(Boolean);
  assert.match(sample, /^# Copy this file to \.env\.preview/m);
  assert.match(sample, /^# Keep \.env\.preview untracked\./m);
  assert.match(sample, /^CW_OUTPUT_DIR=\.output$/m);
  for (const required of [
    "node_modules/", "dist/", ".wrangler/", ".dev.vars", ".env", ".env.*",
    "!.env.sample", ".creator-workspace/", ".output/"
  ]) {
    assert.ok(ignore.includes(required), "missing ignore rule: " + required);
  }
});
