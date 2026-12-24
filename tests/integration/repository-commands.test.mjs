import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const source = file => readFile(path.join(root, file), "utf8");

test("root scripts expose repository validation and per-application Preview deployment commands", async () => {
  const manifest = JSON.parse(await source("package.json"));
  assert.match(manifest.scripts["test:repo"], /tests\/integration\/repository-commands\.test\.mjs/);
  assert.equal(manifest.scripts["validate:repo"], "node scripts/validate-repository.mjs --env-file .env");
  assert.equal(manifest.scripts["deploy:idea-garden"], "node scripts/deploy-idea-garden.mjs --env-file .env");
  assert.equal(manifest.scripts["deploy:identity-hub"], "node scripts/deploy-identity-hub.mjs --env-file .env");
  assert.equal(manifest.scripts["test:workspace"], undefined);
  assert.equal(manifest.scripts["deploy:preview:verify"], undefined);
});

test("repository validation runs root tests and package validation without installing or deploying", async () => {
  const commandSource = await source("scripts/lib/repository-commands.mjs");
  const validation = commandSource.slice(
    shortcut.indexOf("export async function validateRepository"),
    shortcut.indexOf("export async function deployApplicationPreview")
  );
  assert.match(validation, /"run", "test:repo"/);
  assert.match(validation, /loadedEnvironment\.CW_OUTPUT_DIR/);
  assert.match(validation, /"validate", "packages", "--all-packages"/);
  assert.doesNotMatch(validation, /npm\.cmd.*ci|migrate|workflow.*deploy/i);
});

test("each application command runs only its canonical Preview deployment workflow", async () => {
  const helper = await source("scripts/lib/repository-commands.mjs");
  const garden = await source("scripts/deploy-idea-garden.mjs");
  const identity = await source("scripts/deploy-identity-hub.mjs");
  const deployment = helper.slice(helper.indexOf("export async function deployApplicationPreview"));
  assert.match(garden, /application: "idea-garden"/);
  assert.match(identity, /application: "identity-hub"/);
  assert.match(deployment, /"workflow",\s*"deploy"/);
  assert.match(deployment, /"--profile",\s*"preview"/);
  assert.match(deployment, /refuses a Production execution profile/);
  assert.match(deployment, /SOURCE_COMMIT: sourceCommit/);
  assert.doesNotMatch(deployment, /migrate/i);
});

test("commands inspect only new observability runs and print actionable artifact references", async () => {
  const helper = await source("scripts/lib/repository-commands.mjs");
  assert.match(helper, /previousRuns/);
  assert.match(helper, /observabilityRuns/);
  assert.match(helper, /manifest\.json/);
  assert.match(helper, /command\/result\.json/);
  assert.match(helper, /events\.jsonl/);
  assert.match(helper, /operations\//);
  assert.match(helper, /stdout\.log/);
  assert.match(helper, /stderr\.log/);
  assert.match(helper, /summary\.json/);
  assert.match(helper, /Share .*summary\.json/);
  assert.match(helper, /failureTail/);
  assert.match(helper, /last output/);
  assert.doesNotMatch(helper, /stdio:\s*"inherit"/);
  assert.doesNotMatch(helper, /packages\/platform\/cli\/src\/environment/);
  assert.match(helper, /parseEnv/);
});

test("the sample enables local command output and Wrangler's parent directory remains ignored", async () => {
  const environmentSample = await source(".env.sample");
  const gitignore = await source(".gitignore");
  assert.match(environmentSample, /^CW_OUTPUT_DIR=\.output$/m);
  assert.match(gitignore, /^\*\*\/\.wrangler\/$/m);
  assert.match(gitignore, /^\.creator-workspace\/$/m);
  assert.match(gitignore, /^\.creator-workspace-artifact\.json$/m);
});

test("the root test command is renamed consistently in repository documentation", async () => {
  const cli = await source("docs/CLI.md");
  const operations = await source("docs/PLATFORM_OPERATIONS.md");
  const testing = await source("governance/TESTING.md");
  for (const document of [cli, operations, testing]) {
    assert.match(document, /test:repo/);
    assert.doesNotMatch(document, /test:workspace/);
  }
});
