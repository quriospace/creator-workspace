import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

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
  assert.match(command, /OWNER","MEMBER","COLLABORATOR/);
  assert.match(command, /repository!==expectedRepository/);
  assert.match(command, /sha=pr\.head\.sha/);
  assert.match(command, /sha=context\.sha/);
  assert.match(command, /github\.ref != 'refs\/heads\/main'/);
  assert.match(command, /'Development' \|\| 'Production'/);
  assert.match(command, /repository: \$\{\{ steps\.target\.outputs\.repository \}\}/);
  assert.match(command, /ref: \$\{\{ steps\.target\.outputs\.sha \}\}/);
  assert.match(command, /PR HEAD changed during execution/);
});

test("the workflow installs once and scopes credentials to the operation that needs them", () => {
  const command = workflow();
  assert.match(command, /npm ci --ignore-scripts --no-audit --no-fund/);
  assert.doesNotMatch(command, /install-local-dependencies|npm install --prefix|APP_PATHS|app_paths/);
  const install = command.slice(command.indexOf("      - name: Install the declared workspace dependency graph"), command.indexOf("      - name: Let the platform CLI"));
  assert.doesNotMatch(install, /secrets\./);
  const execute = command.slice(command.indexOf("      - name: Execute the command through the platform CLI"), command.indexOf("      - name: Report the CLI result"));
  assert.match(execute, /CLOUDFLARE_API_TOKEN: \$\{\{ steps\.target\.outputs\.needs_deployment_secrets == 'true' && secrets\.CLOUDFLARE_API_TOKEN \|\| '' \}\}/);
  assert.match(execute, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ steps\.target\.outputs\.needs_deployment_secrets == 'true' && secrets\.SUPABASE_SERVICE_ROLE_KEY \|\| '' \}\}/);
  assert.match(execute, /DATA_DATABASE_URL: \$\{\{ steps\.target\.outputs\.needs_database_secret == 'true' && secrets\.DATA_DATABASE_URL \|\| '' \}\}/);
  assert.match(command, /Could not post the PR result comment; see the Actions run summary instead/);
  assert.match(command, /core\.summary\.addHeading/);
});
