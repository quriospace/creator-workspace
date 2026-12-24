import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFile(path.join(root, file), "utf8");

test("root commands express test, validation and Preview deployment intent directly", async () => {
  const manifest = JSON.parse(await read("package.json"));
  assert.equal(manifest.scripts.test, "node --test tests/*.test.mjs");
  assert.equal(
    manifest.scripts.validate,
    "npm test && node packages/platform/cli/bin/cw.mjs validate packages --all-packages --env-file .env.preview --output-dir .output"
  );
  assert.equal(
    manifest.scripts["deploy:idea-garden"],
    "node packages/platform/cli/bin/cw.mjs workflow deploy --app idea-garden --profile preview --env-file .env.preview --output-dir .output"
  );
  assert.equal(
    manifest.scripts["deploy:identity-hub"],
    "node packages/platform/cli/bin/cw.mjs workflow deploy --app identity-hub --profile preview --env-file .env.preview --output-dir .output"
  );
  for (const obsolete of ["test:repo", "test:workspace", "validate:repo", "validate:workspace"]) {
    assert.equal(manifest.scripts[obsolete], undefined, obsolete);
  }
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
