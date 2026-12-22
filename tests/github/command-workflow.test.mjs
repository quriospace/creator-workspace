import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "../..");
const source = file => readFileSync(path.join(root, file), "utf8");
const read = source;
const workflow = file => source(".github/workflows/" + file);

test("the single platform workflow is manual and PR-comment triggered, not push or pull_request triggered", async () => {
  const files = (await readdir(path.join(root, ".github/workflows"))).filter(file => file.endsWith(".yml") || file.endsWith(".yaml")).sort();
  assert.deepEqual(files, ["cw-command.yml"]);
  const command = await workflow("cw-command.yml");
  assert.match(command, /issue_comment:/);
  assert.match(command, /workflow_dispatch:/);
  assert.doesNotMatch(command, /^  (?:push|pull_request):/m);
});

test("PR commands use the exact PR head and Development while direct main dispatch uses Production", async () => {
  const command = await workflow("cw-command.yml");
  assert.match(command, /sha=pr\.head\.sha/);
  assert.match(command, /repository=pr\.head\.repo\?\.full_name/);
  assert.match(command, /sha=context\.sha/);
  assert.match(command, /github\.ref != 'refs\/heads\/main'/);
  assert.match(command, /'Development' \|\| 'Production'/);
  assert.match(command, /repository: \$\{\{ steps\.target\.outputs\.repository \}\}/);
  assert.match(command, /ref: \$\{\{ steps\.target\.outputs\.sha \}\}/);
  assert.match(command, /PR HEAD changed during execution/);
  assert.doesNotMatch(command, /author_association|checks\.create|checks\.update|confirm_production/);
});

test("workspace dependencies are installed once before execution without exposing environment secrets to installation", async () => {
  const command = await workflow("cw-command.yml");
  assert.match(command, /npm install --ignore-scripts --no-audit --no-fund/);
  assert.doesNotMatch(command, /install-local-dependencies|npm install --prefix|APP_PATHS|app_paths/);
  const install = command.slice(command.indexOf("      - name: Install the declared workspace dependency graph"), command.indexOf("      - name: Let the platform CLI"));
  assert.doesNotMatch(install, /secrets\./);
  const execute = command.slice(command.indexOf("      - name: Execute the command through the platform CLI"), command.indexOf("      - name: Report the CLI result"));
  assert.match(execute, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(execute, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
  assert.match(execute, /DATA_DATABASE_URL: \$\{\{ secrets\.DATA_DATABASE_URL \}\}/);
});

test("manual command workflow selects exact source revisions and environment boundaries", () => {
  const workflow = read(".github/workflows/cw-command.yml");
  assert.match(workflow, /issue_comment:/);
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /sha=pr\.head\.sha/);
  assert.match(workflow, /sha=context\.sha/);
  assert.match(workflow, /github\.ref != 'refs\/heads\/main'/);
  assert.match(workflow, /environment: \$\{\{ .*'Development' \|\| 'Production'/);
  assert.doesNotMatch(workflow, /^  (?:pull_request|push):/m);
});
