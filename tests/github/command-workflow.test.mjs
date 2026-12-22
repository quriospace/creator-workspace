import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { DEFAULT_COMMANDS } from "../../scripts/e2e-cw.mjs";

const root = path.resolve(import.meta.dirname, "../..");
const source = file => readFileSync(path.join(root, file), "utf8");
const workflow = () => source(".github/workflows/cw-command.yml");

test("the single platform workflow is manual and PR-comment triggered, not push or pull_request triggered", async () => {
  const files = (await readdir(path.join(root, ".github/workflows"))).filter(file => file.endsWith(".yml") || file.endsWith(".yaml")).sort();
  assert.deepEqual(files, ["cw-command.yml"]);
  const command = workflow();
  assert.match(command, /issue_comment:/);
  assert.match(command, /workflow_dispatch:/);
  assert.doesNotMatch(command, /^  (?:push|pull_request):/m);
});

test("PR commands require a trusted actor and same-repository head while using the exact revision", () => {
  const command = workflow();
  assert.match(command, /author_association/);
  assert.match(command, /issues: write/);
  assert.match(command, /pull-requests: write/);
  assert.match(command, /OWNER","MEMBER","COLLABORATOR/);
  assert.match(command, /repository!==expectedRepository/);
  assert.match(command, /sha=pr\.head\.sha/);
  assert.match(command, /sha=context\.sha/);
  assert.match(command, /github.ref != 'refs\/heads\/main'/);
  assert.match(command, /'Development' \|\| 'Production'/);
  assert.match(command, /repository: \$\{\{ steps\.target\.outputs\.repository \}\}/);
  assert.match(command, /ref: \$\{\{ steps\.target\.outputs\.sha \}\}/);
  assert.match(command, /PR HEAD changed during execution/);
});

test("the workflow installs once and passes Environment credentials to the CLI without command classification", () => {
  const command = workflow();
  assert.match(command, /npm ci --ignore-scripts --no-audit --no-fund/);
  assert.doesNotMatch(command, /install-local-dependencies|npm install --prefix|APP_PATHS|app_paths/);
  const install = command.slice(command.indexOf("      - name: Install the declared workspace dependency graph"), command.indexOf("      - name: Let the platform CLI"));
  assert.doesNotMatch(install, /secrets\./);
  const execute = command.slice(command.indexOf("      - name: Execute the command through the platform CLI"), command.indexOf("      - name: Report the CLI result"));
  assert.match(execute, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(execute, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
  assert.match(execute, /DATA_DATABASE_URL: \$\{\{ secrets\.DATA_DATABASE_URL \}\}/);
  assert.doesNotMatch(command, /needs_(?:deployment|database)_secret/);
  assert.match(command, /Could not post the required PR result comment/);
  assert.match(command, /core\.setFailed/);
  assert.match(command, /core\.summary\.addHeading/);
});

test("the root cw E2E runner covers repository/package validation and both Preview deployment workflows", () => {
  assert.deepEqual(DEFAULT_COMMANDS, [
    "cw validate repository",
    "cw validate packages",
    "cw workflow deploy --app idea-garden",
    "cw workflow deploy --app identity-hub"
  ]);
  const runner = source("scripts/e2e-cw.mjs");
  assert.match(runner, /"ci", "--ignore-scripts", "--no-audit", "--no-fund"/);
  assert.match(runner, /"prepare"/);
  assert.match(runner, /"execute"/);
  assert.match(runner, /CW_EXECUTION_PROFILE: "preview"/);
  assert.match(runner, /git", \["rev-parse", "HEAD"\]/);
  assert.match(runner, /SOURCE_COMMIT: resolveSourceCommit/);
  assert.match(runner, /result\?\.status === "failure"/);
  assert.match(runner, /The cw E2E suite is Preview-only/);
  assert.doesNotMatch(DEFAULT_COMMANDS.join("\n"), /migrate apply|production/i);
});
