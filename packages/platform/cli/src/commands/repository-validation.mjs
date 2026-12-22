import { spawnSync } from "node:child_process";

const TEST_FILES = Object.freeze([
  "tests/github/command-workflow.test.mjs",
  "tests/integration/application-deployment-environments.test.mjs",
  "tests/integration/platform-boundaries.test.mjs"
]);

export async function runRepositoryValidation({ workspaceRoot = process.cwd(), environment = process.env } = {}) {
  const safeEnvironment = Object.fromEntries(
    ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS"]
      .filter(name => typeof environment[name] === "string")
      .map(name => [name, environment[name]])
  );
  const result = spawnSync(process.execPath, ["--test", ...TEST_FILES], {
    cwd: workspaceRoot,
    env: safeEnvironment,
    encoding: "utf8",
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Repository test suite failed with exit code " + result.status + ".");
  return Object.freeze({ operation: "validate:repository", status: "success", testFiles: TEST_FILES });
}
