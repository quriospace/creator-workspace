import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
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
  assert.match(command, /!\s*\[\s*"OWNER"\s*,\s*"MEMBER"\s*,\s*"COLLABORATOR"\s*\]\.includes\(association\)/);
  assert.match(command, /repository\s*!==\s*expectedRepository/);
  assert.match(command, /sha\s*=\s*pr\.head\.sha/);
  assert.match(command, /sha\s*=\s*context\.sha/);
  assert.match(command, /github.ref != 'refs\/heads\/main'/);
  assert.match(command, /'Development' \|\| 'Production'/);
  assert.match(command, /repository: \$\{\{ steps\.target\.outputs\.repository \}\}/);
  assert.match(command, /ref: \$\{\{ steps\.target\.outputs\.sha \}\}/);
  assert.match(command, /PR HEAD changed during execution/);
});

test("the workflow uploads hidden diagnostics and verifies the downloaded artifact contents", () => {
  const command = workflow();
  assert.match(command, /CW_OUTPUT_DIR: \.output/);
  assert.match(command, /uses: actions\/upload-artifact@v4/);
  assert.match(command, /path: \.output\//);
  assert.match(command, /if-no-files-found: error/);
  assert.match(command, /include-hidden-files: true/);
  assert.match(command, /id: upload-diagnostics/);
  assert.match(command, /Verify command diagnostics before upload/);
  assert.match(command, /uses: actions\/download-artifact@v4/);
  assert.match(command, /Verify uploaded artifact contents/);
  assert.match(command, /ARTIFACT_DIRECTORY/);
  assert.match(command, /manifest\.json/);
  assert.match(command, /events\.jsonl/);
  assert.match(command, /command\/stdout\.log/);
  assert.match(command, /command\/stderr\.log/);
  assert.match(command, /retention-days: 14/);
  assert.match(command, /manifest\.storageErrors/);
  assert.match(command, /manifest\.eventCount/);
  assert.match(command, /eventLines\.length !== manifest\.eventCount/);
  assert.match(command, /EXPECTED_DIGEST/);
  assert.match(command, /Downloaded artifact content differs/);
  assert.match(command, /id: verify-diagnostics/);
  assert.match(command, /id: verify-uploaded-diagnostics/);
});

test("artifact verification, transfer and observability failures are part of command success", () => {
  const command = workflow();
  assert.match(command, /steps\.verify-diagnostics\.outcome == 'success'/);
  assert.match(command, /steps\.upload-diagnostics\.outcome == 'success'/);
  assert.match(command, /steps\.download-diagnostics\.outcome == 'success'/);
  assert.match(command, /diagnosticsOutcomes\.every\(outcome => outcome === "success"\)/);
  assert.match(command, /DIAGNOSTICS_OUTCOME:/);
  assert.match(command, /UPLOAD_OUTCOME:/);
  assert.match(command, /DOWNLOAD_OUTCOME:/);
  assert.match(command, /ARTIFACT_VERIFY_OUTCOME:/);
  assert.match(command, /if \(!success\)/);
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
  assert.match(command, /core\.summary\s*\.addHeading/);
  assert.ok(command.includes('const comment = ['));
  assert.ok(command.includes('.join("\\n")'));
  assert.ok(!command.includes('.join("\\\\n")'));
  assert.match(command, /body: comment/);
  assert.match(command, /Workflow run:/);
});
