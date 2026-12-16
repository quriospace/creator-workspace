import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { readConfig, requireAbsolutePaths } from "../src/internal/config.mjs";
import { assertSafeOutputDirectory } from "../src/internal/build.mjs";
import { validateArtifactTree } from "../src/internal/artifact-validation.mjs";

test("CLI config path values resolve relative to the config file", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "platform-config-"));
  try {
    mkdirSync(path.join(root, "config"));
    writeFileSync(path.join(root, "config", "build.json"), JSON.stringify({ projectId: "sample", buildType: "preview", outputDir: "../out", protectedPaths: ["../src"] }));
    const config = readConfig(path.join(root, "config", "build.json"));
    assert.equal(config.outputDir, path.join(root, "out"));
    assert.deepEqual(config.protectedPaths, [path.join(root, "src")]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("programmatic API rejects relative paths", () => {
  assert.throws(() => requireAbsolutePaths({ outputDir: "relative" }, ["outputDir"]), /absolute path/);
});

test("cleanup rejects workspace roots, outside paths and protected source overlaps", () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "platform-workspace-"));
  const root = path.join(temp, "workspace");
  mkdirSync(root);
  try {
    assert.throws(() => assertSafeOutputDirectory(root, root, [], "sample"), /Refusing to delete/);
    assert.throws(() => assertSafeOutputDirectory(temp, root, [], "sample"), /Refusing to delete/);
    assert.throws(() => assertSafeOutputDirectory(path.join(root, "_output", "source"), root, [path.join(root, "_output", "source", "projects", "sample")], "sample"), /overlaps/);
    assert.throws(() => assertSafeOutputDirectory(path.join(root, "_output", "source", "projects", "sample"), root, [path.join(root, "_output", "source")], "sample"), /overlaps/);
    assert.throws(() => assertSafeOutputDirectory(path.join(root, "scripts", "sample"), root, [path.join(root, "scripts")], "sample"), /overlaps/);
    assert.throws(() => assertSafeOutputDirectory(path.join(root, "_output", "deployment"), root, [], "sample"), /dedicated/);
    assert.equal(assertSafeOutputDirectory(path.join(root, "_output", "deployment", "sample"), root, [path.join(root, "scripts")], "sample"), path.join(root, "_output", "deployment", "sample"));
  } finally { rmSync(temp, { recursive: true, force: true }); }
});

test("cleanup rejects symlinked output ancestors", () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "platform-output-"));
  const workspace = path.join(temp, "workspace");
  const external = path.join(temp, "external");
  try {
    mkdirSync(workspace);
    mkdirSync(path.join(workspace, "_output"));
    mkdirSync(external);
    symlinkSync(external, path.join(workspace, "_output/deployment"));
    assert.throws(() => assertSafeOutputDirectory(path.join(workspace, "_output/deployment", "sample"), workspace, [], "sample"), /symlink/);
  } finally { rmSync(temp, { recursive: true, force: true }); }
});

test("artifact preflight rejects symlinks, credential files and unsupported entries", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "platform-artifact-"));
  try {
    writeFileSync(path.join(root, "index.html"), "<html/>");
    writeFileSync(path.join(root, "bundle.js"), "export default 1");
    validateArtifactTree(root);
    writeFileSync(path.join(root, ".env"), "TOKEN=secret");
    assert.throws(() => validateArtifactTree(root), /forbidden/);
    rmSync(path.join(root, ".env"));
    writeFileSync(path.join(root, "credentials.txt"), "a private token");
    assert.throws(() => validateArtifactTree(root), /forbidden/);
    rmSync(path.join(root, "credentials.txt"));
    writeFileSync(path.join(root, "id_rsa"), "private");
    assert.throws(() => validateArtifactTree(root), /forbidden/);
    rmSync(path.join(root, "id_rsa"));
    writeFileSync(path.join(root, "bundle.exe"), "binary");
    assert.throws(() => validateArtifactTree(root), /unsupported file type/);
    rmSync(path.join(root, "bundle.exe"));
    symlinkSync(path.join(root, "index.html"), path.join(root, "linked.html"));
    assert.throws(() => validateArtifactTree(root), /symlink/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
