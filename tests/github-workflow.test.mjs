import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createCommandReport } from "../.github/scripts/report-command.mjs";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFileSync(path.join(root, file), "utf8");
const workflow = () => source(".github/workflows/cw-command.yml");

test("the single platform workflow is manual and PR-comment triggered, not push or pull_request triggered", async () => {
  const files = (await readdir(path.join(root, ".github/workflows"))).filter(file => /\.ya?ml$/.test(file)).sort();
  assert.deepEqual(files, ["cw-command.yml"]);
  assert.match(workflow(), /issue_comment:/);
  assert.match(workflow(), /workflow_dispatch:/);
  assert.doesNotMatch(workflow(), /^  (?:push|pull_request):/m);
});

test("GitHub workflow retains authorization, exact checkout, permissions and environment selection", () => {
  const command = workflow();
  for (const pattern of [/author_association/, /OWNER.*MEMBER.*COLLABORATOR/s, /repository !== context\.repo\.owner/, /sha = pr\.head\.sha/, /sha = context\.sha/, /contents: read/, /issues: write/, /pull-requests: write/, /actions\/checkout@v4/, /persist-credentials: false/, /PREFERRED_RUNNER/, /Development/, /Production/]) assert.match(command, pattern);
});

test("GitHub workflow delegates diagnostics verification and reporting to GitHub-only scripts", () => {
  const command = workflow();
  assert.match(command, /node \.github\/scripts\/verify-diagnostics\.mjs --directory \.output/);
  assert.match(command, /node \.github\/scripts\/verify-diagnostics\.mjs --directory "\$ARTIFACT_DIRECTORY" --compare/);
  assert.match(command, /node \.github\/scripts\/report-command\.mjs/);
  assert.doesNotMatch(command, /createHash|manifest\.storageErrors|manifest\.eventCount|function files\(/);
  assert.match(command, /actions\/upload-artifact@v4/);
  assert.match(command, /actions\/download-artifact@v4/);
  assert.match(command, /include-hidden-files: true/);
  assert.match(command, /if-no-files-found: error/);
});

test("only command execution receives deployment and database credentials", () => {
  const command = workflow();
  const install = command.slice(command.indexOf("      - name: Install the declared workspace dependency graph"), command.indexOf("      - name: Let the platform CLI"));
  const prepare = command.slice(command.indexOf("      - name: Let the platform CLI"), command.indexOf("      - name: Execute the command"));
  assert.doesNotMatch(install + prepare, /secrets\./);
  const execute = command.slice(command.indexOf("      - name: Execute the command"), command.indexOf("      - name: Verify command diagnostics"));
  assert.match(execute, /CLOUDFLARE_API_TOKEN: \$\{\{ secrets\.CLOUDFLARE_API_TOKEN \}\}/);
  assert.match(execute, /SUPABASE_SERVICE_ROLE_KEY: \$\{\{ secrets\.SUPABASE_SERVICE_ROLE_KEY \}\}/);
  assert.match(execute, /DATA_DATABASE_URL: \$\{\{ secrets\.DATA_DATABASE_URL \}\}/);
  assert.match(command, /Could not post the required PR result comment/);
});

 
test("command reporting accepts validation results without operation status but enforces operation results", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "cw-command-report-"));
  const resultFile = path.join(directory, "result.json");
  const outcomes = {
    PREPARE_OUTCOME: "success",
    EXECUTE_OUTCOME: "success",
    DIAGNOSTICS_OUTCOME: "success",
    UPLOAD_OUTCOME: "success",
    DOWNLOAD_OUTCOME: "success",
    ARTIFACT_VERIFY_OUTCOME: "success",
    SHA: "revision"
  };
  try {
    await writeFile(resultFile, JSON.stringify({ contractsOnly: false, selected: [] }));
    const validation = await createCommandReport({
      ...outcomes,
      COMMAND_TEXT: "cw validate packages",
      RESULT_FILE: resultFile
    });
    assert.equal(validation.success, true);
    assert.equal(validation.resultError, null);

    await writeFile(resultFile, JSON.stringify([{ id: "idea-garden" }]));
    const applications = await createCommandReport({
      ...outcomes,
      COMMAND_TEXT: "cw apps list",
      RESULT_FILE: resultFile
    });
    assert.equal(applications.success, true);
    assert.equal(applications.resultError, null);

    await writeFile(resultFile, JSON.stringify({ operation: "test", status: "failure" }));
    const failedOperation = await createCommandReport({
      ...outcomes,
      COMMAND_TEXT: "cw test --all",
      RESULT_FILE: resultFile
    });
    assert.equal(failedOperation.success, false);
    assert.equal(failedOperation.resultError, null);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
