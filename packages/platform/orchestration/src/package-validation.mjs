import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import {
  discoverValidationPackages,
  getValidationChecks,
  selectAffectedValidationPackages
} from "@creator-workspace/platform-registry";

const VARIANTS = new Set(["must", "browser", "all"]);

function fail(message) { throw new Error(message); }

function run(command, args, cwd, environment) {
  const result = spawnSync(command, args, { cwd, env: environment, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) fail(command + " exited " + result.status + " in " + cwd);
}

/** Validate package declarations, select the requested package set and execute its owned checks. */
export async function validatePackages({
  workspaceRoot = process.cwd(),
  variant = "must",
  base,
  head,
  packageId,
  runAllPackages = false,
  contractsOnly = false,
  environment = process.env,
  npmCommand = "npm"
} = {}) {
  const root = path.resolve(workspaceRoot);
  const packages = await discoverValidationPackages({ workspaceRoot: root });
  if (contractsOnly) return Object.freeze({ contractsOnly: true, packages });
  if (!VARIANTS.has(variant)) fail("variant must be must, browser or all.");
  if (runAllPackages && packageId) fail("Package targeting and full validation are mutually exclusive.");
  if (Boolean(base) !== Boolean(head)) fail("Both exact comparison revisions are required.");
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
    runAll: runAllPackages || (files === null && !packageId),
    packageId
  });
  process.stdout.write("Selected " + selected.length + " package(s) for " + variant + ".\n");
  for (const record of selected) {
    run(npmCommand, ["install", "--prefix", record.dir, "--no-audit", "--no-fund"], root, environment);
  }
  for (const record of selected) {
    for (const script of getValidationChecks(record, variant)) {
      run(npmCommand, ["--prefix", record.dir, "run", script], root, environment);
    }
  }
  return Object.freeze({ contractsOnly: false, variant, packageId: packageId || null, selected });
}
