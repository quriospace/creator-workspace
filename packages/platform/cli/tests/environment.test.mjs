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
test("does not allow environment keys to mutate object prototypes", () => {
  const parsed = parseEnvironmentFile("__proto__=safe\nconstructor=also-safe");
  assert.equal(Object.hasOwn(parsed, "__proto__"), true);
  assert.equal(parsed.__proto__, "safe");
  assert.equal(Object.getPrototypeOf(parsed), Object.prototype);
});
test("rejects malformed assignments and unterminated quotes", () => {
  assert.throws(() => parseEnvironmentFile("not-an-assignment"), /Invalid environment assignment/);
  assert.throws(() => parseEnvironmentFile("TOKEN=\"unfinished"), /Invalid quoted value/);
});
test("loads env files without overriding shell-provided values", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-env-"));
  try {
    await writeFile(path.join(root, ".env.local"), "FROM_FILE=loaded\nOVERRIDE=file\n");
    const env = await loadEnvironment({ cwd: root, envFile: ".env.local", baseEnvironment: { OVERRIDE: "shell", FROM_SHELL: "yes" } });
    assert.equal(env.FROM_FILE, "loaded");
    assert.equal(env.OVERRIDE, "shell");
    assert.equal(env.FROM_SHELL, "yes");
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("rejects symlinked env files and missing explicitly selected files", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-env-safe-"));
  try {
    await writeFile(path.join(root, "secrets"), "TOKEN=value");
    await symlink(path.join(root, "secrets"), path.join(root, ".env.link"));
    await assert.rejects(loadEnvironment({ cwd: root, envFile: ".env.link", baseEnvironment: {} }), /non-symlink/);
    await assert.rejects(loadEnvironment({ cwd: root, envFile: ".missing", baseEnvironment: {} }), /ENOENT/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
