import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import {
  discoverValidationPackages,
  getValidationChecks,
  selectAffectedValidationPackages
} from "@creator-workspace/platform-registry";

function fail(message) { throw new Error(message); }

function run(command, args, cwd, environment, runner, output, context) {
  output.write("  [RUN] " + context + "\n");
  const result = runner(command, args, { cwd, env: environment, stdio: "inherit" });
  if (result.error) throw new Error(context + ": " + result.error.message, { cause: result.error });
  if (result.status !== 0) fail(context + " exited " + result.status + " in " + cwd);
  output.write("  [PASS] " + context + "\n");
}

/** Validate package declarations, select the requested package set and execute its owned checks. */
export async function validatePackages({
  workspaceRoot = process.cwd(),
  group = "all",
  base,
  head,
  packageId,
  runAllPackages = false,
  scope = "all",
  includeDependents = true,
  contractsOnly = false,
  environment = process.env,
  npmCommand = "npm",
  runner = spawnSync,
  output = process.stdout
} = {}) {
  const root = path.resolve(workspaceRoot);
  const packages = await discoverValidationPackages({ workspaceRoot: root });
  if (contractsOnly) return Object.freeze({ contractsOnly: true, packages });
  if (typeof group !== "string" || !/^[a-z][a-z0-9-]*$/.test(group)) fail("group must be a valid declared validation group or all.");
  if (!["all", "changed"].includes(scope)) fail("scope must be all or changed.");
  if (runAllPackages && packageId) fail("Package targeting and full validation are mutually exclusive.");
  if (scope === "changed" && (!base || !head || packageId || runAllPackages)) {
    fail("Changed scope requires exact base/head revisions and cannot target a package or all packages.");
  }
  if (scope === "all" && (base || head)) {
    fail("Base/head revisions are only supported with changed scope.");
  }
  let files = null;
  if (base && head) {
    try {
      files = execFileSync("git", ["-C", root, "diff", "--no-renames", "--name-only", base + "..." + head], {
        encoding: "utf8"
      }).split("\n").filter(Boolean);
    } catch {
      fail("Cannot compare exact revisions; refusing to skip tests.");
    }
  }
  const selected = selectAffectedValidationPackages(packages, files || [], {
    runAll: scope === "all" && !packageId, packageId, includeDependents, changedScope: scope === "changed"
  });
  if (scope === "changed" && selected.length === 0) fail("No package-owned changes were found in the selected comparison range.");

  // Package validation is hermetic: local checks must not inherit deployment or provider credentials.
  const safeNames = ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS"];
  const validationEnvironment = Object.fromEntries(
    safeNames.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]])
  );
  validationEnvironment.NODE_ENV = "test";
  output.write("Selected " + selected.length + " package(s) for " + group + ".\n");

  for (const [index, record] of selected.entries()) {
    const checks = getValidationChecks(record, group);
    output.write("\n========== [" + (index + 1) + "/" + selected.length + "] " + record.id + " (" + record.relative + ") ==========\n");
    if (!checks.length) {
      output.write("  No checks declared for group " + group + ".\n");
      continue;
    }
    for (const [checkIndex, script] of checks.entries()) {
      const context = record.id + " :: " + script + " [" + (checkIndex + 1) + "/" + checks.length + "]";
      try {
        run(npmCommand, ["--prefix", record.dir, "run", script], root, validationEnvironment, runner, output, context);
      } catch (error) {
        output.write("  [FAIL] " + context + "\n");
        throw error;
      }
    }
    output.write("========== [PASS] " + record.id + " ==========\n");
  }
  output.write("\nValidated " + selected.length + " package(s) successfully.\n");
  return Object.freeze({ contractsOnly: false, group, scope, includeDependents, packageId: packageId || null, selected });
}
