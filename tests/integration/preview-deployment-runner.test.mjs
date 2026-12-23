import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const source = file => readFile(path.join(root, file), "utf8");

test("the root repository test command owns the Preview runner contract test", async () => {
  const manifest = JSON.parse(await source("package.json"));
  assert.match(manifest.scripts["test:repository"], /tests\/integration\/preview-deployment-runner\.test\.mjs/);
  assert.equal(manifest.scripts["deploy:preview:verify"], "node scripts/verify-preview-deployments.mjs");
});

test("the Preview runner installs dependencies, runs root and package validation, then deploys each app", async () => {
  const runner = await source("scripts/verify-preview-deployments.mjs");
  assert.match(runner, /"ci", "--ignore-scripts", "--no-audit", "--no-fund"/);
  assert.match(runner, /"test:repository"/);
  assert.match(runner, /"validate", "packages"/);
  assert.match(runner, /"prepare"/);
  assert.match(runner, /"execute"/);

  const repositoryTests = runner.indexOf('"test:repository"');
  const packageValidation = runner.indexOf('"validate", "packages"');
  const firstPrepare = runner.indexOf('"command", "prepare"');
  const firstExecute = runner.indexOf('"command", "execute"');
  assert.ok(repositoryTests >= 0 && repositoryTests < packageValidation);
  assert.ok(packageValidation < firstPrepare);
  assert.ok(firstPrepare < firstExecute);

  for (const application of ["idea-garden", "identity-hub"]) {
    assert.ok(runner.includes('"'+application+'"'));
  }
  assert.match(runner, /Prepare .* Preview deployment/);
  assert.match(runner, /Execute .* Preview deployment and live verification/);
  assert.match(runner, /Preview verification summary/);
});

test("the Preview runner pins source, passes the selected env file and refuses Production", async () => {
  const runner = await source("scripts/verify-preview-deployments.mjs");
  assert.match(runner, /SOURCE_COMMIT: sourceCommit/);
  assert.match(runner, /CW_EXECUTION_PROFILE: "preview"/);
  assert.match(runner, /--env-file/);
  assert.match(runner, /Environment file does not exist/);
  assert.match(runner, /refuses a Production execution profile/);
  assert.match(runner, /result\?\.status !== "success"/);
  assert.doesNotMatch(runner, /migrate/i);
});

test("per-application live-test URLs are resolved by the platform testing package", async () => {
  const testing = await source("packages/platform/testing/src/testing.mjs");
  assert.match(testing, /app\.application\.id\.toUpperCase\(\)/);
  assert.match(testing, /APP_BASE_URL/);
});

test("the Preview environment sample is trackable and contains placeholders rather than credentials", async () => {
  const environmentSample = await source(".env.sample");
  const gitignore = await source(".gitignore");
  assert.match(gitignore, /^!\.env\.sample$/m);
  for (const name of [
    "IDENTITY_PROVIDER_URL",
    "IDENTITY_PROVIDER_PUBLISHABLE_KEY",
    "SUPABASE_URL",
    "SUPABASE_PUBLISHABLE_KEY",
    "APP_CONFIG_IDENTITY_PROVIDER_URL",
    "APP_CONFIG_IDENTITY_PROVIDER_PUBLISHABLE_KEY",
    "CLOUDFLARE_API_TOKEN",
    "IDENTITY_COOKIE_SECRET",
    "TURNSTILE_SECRET_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "DATA_DATABASE_URL"
  ]) assert.match(environmentSample, new RegExp("^" + name + "=", "m"));
  assert.doesNotMatch(environmentSample, /^(?:[A-Z0-9_]*(?:SECRET|TOKEN|KEY)[A-Z0-9_]*)=(?!replace-with-)/m);
});
