import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdtemp, rm, writeFile, symlink } from "node:fs/promises";
import { loadEnvironment, parseEnvironmentFile } from "../src/environment.mjs";

test("parses comments, export syntax, quoted values and empty values", () => {
  assert.deepEqual(parseEnvironmentFile(" # comment\nA=one\nexport B='two words'\nC=\"three # words\" # tail\nD=\nURL=https://example.test/path#fragment\nE=\"escaped \\\"quote\\\"\""), {
    A: "one", B: "two words", C: "three # words", D: "", URL: "https://example.test/path#fragment", E: 'escaped "quote"'
  });
});

test("keeps prototype-sensitive keys as ordinary environment keys", () => {
  const parsed = parseEnvironmentFile("__proto__=safe\nconstructor=also-safe");
  assert.equal(Object.hasOwn(parsed, "__proto__"), true);
  assert.equal(parsed.__proto__, "safe");
  assert.equal(Object.getPrototypeOf(parsed), Object.prototype);
});

test("rejects malformed assignments and unterminated quotes", () => {
  assert.throws(() => parseEnvironmentFile("not-an-assignment"), /Invalid environment assignment/);
  assert.throws(() => parseEnvironmentFile("TOKEN=\"unfinished"), /Invalid quoted value/);
});

test("optional environment files load when present and are ignored only when absent", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-env-optional-"));
  try {
    const missing = await loadEnvironment({ cwd: root, envFileIfPresent: ".env.preview", baseEnvironment: { FROM_SHELL: "yes" } });
    assert.deepEqual(missing, { FROM_SHELL: "yes" });
    await writeFile(path.join(root, ".env.preview"), "FROM_FILE=loaded\nOVERRIDE=file\n");
    const loaded = await loadEnvironment({ cwd: root, envFileIfPresent: ".env.preview", baseEnvironment: { OVERRIDE: "shell" } });
    assert.equal(loaded.FROM_FILE, "loaded");
    assert.equal(loaded.OVERRIDE, "shell");
    await writeFile(path.join(root, ".env.preview"), "INVALID_ASSIGNMENT\n");
    await assert.rejects(loadEnvironment({ cwd: root, envFileIfPresent: ".env.preview", baseEnvironment: {} }), /Invalid environment assignment/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("missing required environment files and CW_ENV_FILE remain errors", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-env-required-"));
  try {
    await assert.rejects(loadEnvironment({ cwd: root, envFile: ".env.preview", baseEnvironment: {} }), { code: "ENOENT" });
    await assert.rejects(loadEnvironment({ cwd: root, baseEnvironment: { CW_ENV_FILE: ".env.preview" } }), { code: "ENOENT" });
    await assert.rejects(loadEnvironment({ cwd: root, envFile: ".env", envFileIfPresent: ".env.preview", baseEnvironment: {} }), /not both/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("shell environment wins over file values and symlinks are rejected", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-env-"));
  try {
    await writeFile(path.join(root, ".env.local"), "FROM_FILE=loaded\nOVERRIDE=file\n");
    const env = await loadEnvironment({ cwd: root, envFile: ".env.local", baseEnvironment: { OVERRIDE: "shell" } });
    assert.equal(env.FROM_FILE, "loaded");
    assert.equal(env.OVERRIDE, "shell");
    await writeFile(path.join(root, "secrets"), "TOKEN=value");
    await symlink(path.join(root, "secrets"), path.join(root, ".env.link"));
    await assert.rejects(loadEnvironment({ cwd: root, envFile: ".env.link", baseEnvironment: {} }), /non-symlink/);
    await assert.rejects(loadEnvironment({ cwd: root, envFileIfPresent: ".env.link", baseEnvironment: {} }), /non-symlink/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
