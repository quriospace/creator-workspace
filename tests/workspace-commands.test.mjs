import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cleanWorkspaceArtifacts } from "../scripts/clean.mjs";

const root = path.resolve(import.meta.dirname, "..");
const read = file => readFile(path.join(root, file), "utf8");

test("root operational scripts delegate directly to the platform CLI", async () => {
  const manifest = JSON.parse(await read("package.json"));
  assert.equal(manifest.scripts.cw, "node node_modules/@creator-workspace/platform-cli/bin/cw.mjs");
  assert.equal(manifest.scripts.validate, "npm run cw -- validate workspaces --output-dir .output");
  for (const app of ["idea-garden", "identity-hub"]) {
    assert.equal(manifest.scripts["deploy:" + app],
      "npm run cw -- workflow deploy --app " + app + " --profile preview --env-file-if-present .env.preview --output-dir .output");
    assert.equal(manifest.scripts["deploy:" + app + ":dry-run"], "npm run deploy:" + app + " -- --dry-run");
  }
  for (const file of ["scripts/validate.mjs", "scripts/deploy.mjs", "scripts/sequence-runner.mjs", "scripts/command-options.mjs"]) {
    await assert.rejects(read(file), { code: "ENOENT" });
  }
});

test("root clean command removes generated app and workspace output only", async () => {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-clean-"));
  const appNames = ["idea-garden", "identity-hub"];
  const generated = ["dist", ".wrangler", ".creator-workspace"];
  try {
    for (const app of appNames) {
      const appRoot = path.join(workspaceRoot, "packages", "apps", app);
      await mkdir(path.join(appRoot, "src"), { recursive: true });
      await writeFile(path.join(appRoot, "package.json"), "{}");
      await writeFile(path.join(appRoot, "src", "index.mjs"), "source");
      for (const directory of generated) {
        await mkdir(path.join(appRoot, directory), { recursive: true });
        await writeFile(path.join(appRoot, directory, "generated.txt"), "generated");
      }
    }
    await mkdir(path.join(workspaceRoot, ".output", "runs", "run-1"), { recursive: true });
    await writeFile(path.join(workspaceRoot, ".output", "runs", "run-1", "manifest.json"), "{}");
    await writeFile(path.join(workspaceRoot, "packages", "apps", "README.md"), "keep");

    const removed = await cleanWorkspaceArtifacts(workspaceRoot);
    assert.equal(removed.length, appNames.length * generated.length + 1);
    assert.deepEqual((await readdir(path.join(workspaceRoot, "packages", "apps", "idea-garden"))).sort(), ["package.json", "src"]);
    assert.deepEqual((await readdir(path.join(workspaceRoot, "packages", "apps", "identity-hub"))).sort(), ["package.json", "src"]);
    assert.equal(await readFile(path.join(workspaceRoot, "packages", "apps", "idea-garden", "src", "index.mjs"), "utf8"), "source");
    assert.equal(await readFile(path.join(workspaceRoot, "packages", "apps", "README.md"), "utf8"), "keep");
    await assert.rejects(readFile(path.join(workspaceRoot, ".output", "runs", "run-1", "manifest.json")), { code: "ENOENT" });
    assert.deepEqual(await cleanWorkspaceArtifacts(workspaceRoot), []);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("root scripts remain minimal and flat", async () => {
  assert.deepEqual((await readdir(path.join(root, "scripts"))).sort(), ["clean.mjs", "npm-runner.mjs"]);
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
});
