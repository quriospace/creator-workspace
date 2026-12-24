import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFile(path.join(root, file), "utf8");

test("root commands use the installed platform CLI package and flat script entry points", async () => {
  const manifest = JSON.parse(await read("package.json"));
  assert.equal(manifest.devDependencies["@creator-workspace/platform-cli"], "^0.2.0");
  assert.equal(manifest.scripts.validate, "node scripts/validate.mjs");
  assert.equal(manifest.scripts["deploy:idea-garden"], "node scripts/deploy-idea-garden.mjs");
  assert.equal(manifest.scripts["deploy:identity-hub"], "node scripts/deploy-identity-hub.mjs");
  for (const obsolete of ["test:repo", "test:workspace", "validate:repo", "validate:workspace"]) {
    assert.equal(manifest.scripts[obsolete], undefined, obsolete);
  }
  const cli = JSON.parse(await read("packages/platform/cli/package.json"));
  assert.equal(cli.bin.cw, "./bin/cw.mjs");
  const scripts = await Promise.all([
    read("scripts/validate.mjs"),
    read("scripts/deploy-idea-garden.mjs"),
    read("scripts/deploy-identity-hub.mjs")
  ]);
  assert.match(scripts[0], /npm.*test/);
  assert.match(scripts[0], /cw.*validate.*packages.*--all-packages/);
  assert.match(scripts[1], /workflow.*deploy.*--app.*idea-garden.*--profile.*preview/);
  assert.match(scripts[2], /workflow.*deploy.*--app.*identity-hub.*--profile.*preview/);
  assert.ok(scripts.every(script => /\.env\.preview/.test(script)));
});

test("root operational scripts are directly under scripts without helper subdirectories", async () => {
  const entries = await readdir(path.join(root, "scripts"), { withFileTypes: true });
  assert.deepEqual(entries.filter(entry => entry.isDirectory()), []);
  assert.deepEqual(entries.filter(entry => entry.isFile()).map(entry => entry.name).sort(), [
    "deploy-idea-garden.mjs",
    "deploy-identity-hub.mjs",
    "validate.mjs"
  ]);
});

test("all root-level tests live directly in tests without category subfolders", async () => {
  const entries = await readdir(path.join(root, "tests"), { withFileTypes: true });
  assert.ok(entries.length > 0);
  assert.ok(entries.every(entry => entry.isFile() && entry.name.endsWith(".test.mjs")));
});

test("Preview environment template and ignore rules agree", async () => {
  const sample = await read(".env.sample");
  const ignore = (await read(".gitignore")).split(/\r?\n/).filter(Boolean);
  assert.match(sample, /^# Copy this file to \.env\.preview/m);
  assert.match(sample, /^# Keep \.env\.preview untracked\./m);
  assert.match(sample, /^CW_OUTPUT_DIR=\.output$/m);
  for (const required of ["node_modules/", "dist/", ".wrangler/", ".dev.vars", ".env", ".env.*", "!.env.sample", ".creator-workspace/", ".output/"]) {
    assert.ok(ignore.includes(required), "missing ignore rule: " + required);
  }
  for (const stale of ["**/node_modules/", "!.env.example", ".creator-workspace-artifact.json", "coverage/", "playwright-report/", "test-results/"]) {
    assert.ok(!ignore.includes(stale), "stale ignore rule remains: " + stale);
  }
});
