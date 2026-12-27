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
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("loads serialized GitHub variables without exposing the transport payload", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-env-vars-"));
  try {
    await writeFile(path.join(root, ".env"), "FROM_FILE=file\nOVERRIDE=file\n");
    const env = await loadEnvironment({
      cwd: root,
      baseEnvironment: {
        CW_GITHUB_VARS: JSON.stringify({ FROM_GITHUB: "github", OVERRIDE: "github" }),
        OVERRIDE: "process"
      }
    });
    assert.equal(env.FROM_FILE, "file");
    assert.equal(env.FROM_GITHUB, "github");
    assert.equal(env.OVERRIDE, "process");
    assert.equal(Object.hasOwn(env, "CW_GITHUB_VARS"), false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects malformed serialized GitHub variables", async () => {
  await assert.rejects(
    loadEnvironment({ cwd: process.cwd(), baseEnvironment: { CW_GITHUB_VARS: "[]" } }),
    /valid JSON object/
  );
  await assert.rejects(
    loadEnvironment({ cwd: process.cwd(), baseEnvironment: { CW_GITHUB_VARS: JSON.stringify({ "BAD-NAME": "value" }) } }),
    /invalid environment variable/
  );
});

test("derives shared configuration aliases and defaults from GitHub variables", async () => {
  const env = await loadEnvironment({
    cwd: process.cwd(),
    baseEnvironment: {
      CW_GITHUB_VARS: JSON.stringify({
        SUPABASE_URL: "https://identity.example.test",
        SUPABASE_PUBLISHABLE_KEY: "publishable",
        TURNSTILE_SITE_KEY: "site-key",
        IDENTITY_HUB_URL: "https://hub.example.test"
      })
    }
  });
  assert.equal(env.IDENTITY_PROVIDER_URL, "https://identity.example.test");
  assert.equal(env.IDENTITY_PROVIDER_PUBLISHABLE_KEY, "publishable");
  assert.equal(env.APP_CONFIG_IDENTITY_PROVIDER_URL, "https://identity.example.test");
  assert.equal(env.APP_CONFIG_IDENTITY_PROVIDER_PUBLISHABLE_KEY, "publishable");
  assert.equal(env.APP_CONFIG_IDENTITY_TURNSTILE_SITE_KEY, "site-key");
  assert.equal(env.APP_CONFIG_IDENTITY_HUB_URL, "https://hub.example.test");
  assert.equal(env.AI_ENABLED, "false");
  assert.equal(env.AI_MODEL, "@cf/meta/llama-3.1-8b-instruct-fast");
});

test("explicit process values override derived GitHub variable aliases", async () => {
  const env = await loadEnvironment({
    cwd: process.cwd(),
    baseEnvironment: {
      CW_GITHUB_VARS: JSON.stringify({ SUPABASE_URL: "https://github.example.test" }),
      IDENTITY_PROVIDER_URL: "https://explicit.example.test"
    }
  });
  assert.equal(env.IDENTITY_PROVIDER_URL, "https://explicit.example.test");
});
