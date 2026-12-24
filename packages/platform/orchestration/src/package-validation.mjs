import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";
import { discoverValidationPackages, getValidationChecks, selectAffectedValidationPackages } from "@creator-workspace/platform-registry";
import { publishPlatformEvent } from "@creator-workspace/platform-contracts";

function fail(message) { throw new Error(message); }

async function run(command, args, cwd, environment, runner, context, events, metadata) {
  await publishPlatformEvent(events, { type: "validation.check.started", source: "platform-orchestration", data: { ...metadata, check: context } });
  const result = runner(command, args, { cwd, env: environment, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) if (value && String(value).length) {
    await publishPlatformEvent(events, { type: "validation.check.output", source: "platform-orchestration", data: { ...metadata, check: context, stream, chunk: String(value) } });
  }
  if (result.error || result.status !== 0) {
    const message = result.error ? result.error.message : context + " exited " + result.status + " in " + cwd;
    await publishPlatformEvent(events, { type: "validation.check.failed", source: "platform-orchestration", data: { ...metadata, check: context, message, exitCode: result.status } });
    throw new Error(context + ": " + message, result.error ? { cause: result.error } : undefined);
  }
  await publishPlatformEvent(events, { type: "validation.check.completed", source: "platform-orchestration", data: { ...metadata, check: context } });
}

/** Validate package declarations, select the requested package set and execute its owned checks. */
export async function validatePackages({
  workspaceRoot = process.cwd(), group = "all", base, head, packageId, runAllPackages = false,
  scope = "all", includeDependents = true, contractsOnly = false, environment = process.env,
  npmCommand = "npm", runner = spawnSync, events
} = {}) {
  const root = path.resolve(workspaceRoot);
  const packages = await discoverValidationPackages({ workspaceRoot: root });
  if (contractsOnly) {
    const metadata = { group, scope, packageCount: packages.length, contractsOnly: true };
    await publishPlatformEvent(events, {
      type: "validation.started",
      source: "platform-orchestration",
      data: metadata
    });
    for (const [index, record] of packages.entries()) {
      const packageData = {
        ...metadata,
        packageId: record.id,
        packagePath: record.relative,
        packageIndex: index + 1,
        packageTotal: packages.length
      };
      await publishPlatformEvent(events, {
        type: "validation.package.started",
        source: "platform-orchestration",
        data: packageData
      });
      await publishPlatformEvent(events, {
        type: "validation.package.completed",
        source: "platform-orchestration",
        data: packageData
      });
    }
    await publishPlatformEvent(events, {
      type: "validation.completed",
      source: "platform-orchestration",
      data: {
        ...metadata,
        status: "success",
        selectedPackageIds: packages.map(item => item.id)
      }
    });
    return Object.freeze({ contractsOnly: true, packages });
  }
  if (typeof group !== "string" || !/^[a-z][a-z0-9-]*$/.test(group)) fail("group must be a valid declared validation group or all.");
  if (!["all", "changed"].includes(scope)) fail("scope must be all or changed.");
  if (runAllPackages && packageId) fail("Package targeting and full validation are mutually exclusive.");
  if (scope === "changed" && (!base || !head || packageId || runAllPackages)) fail("Changed scope requires exact base/head revisions and cannot target a package or all packages.");
  if (scope === "all" && (base || head)) fail("Base/head revisions are only supported with changed scope.");
  let files = null;
  if (base && head) {
    try { files = execFileSync("git", ["-C", root, "diff", "--no-renames", "--name-only", base + "..." + head], { encoding: "utf8" }).split("\n").filter(Boolean); }
    catch { fail("Cannot compare exact revisions; refusing to skip tests."); }
  }
  const selected = selectAffectedValidationPackages(packages, files || [], { runAll: scope === "all" && !packageId, packageId, includeDependents, changedScope: scope === "changed" });
  if (scope === "changed" && selected.length === 0) fail("No package-owned changes were found in the selected comparison range.");
  const safeNames = ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS"];
  const validationEnvironment = Object.fromEntries(safeNames.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
  validationEnvironment.NODE_ENV = "test";
  const metadata = { group, scope, packageCount: selected.length };
  await publishPlatformEvent(events, { type: "validation.started", source: "platform-orchestration", data: metadata });
  for (const [index, record] of selected.entries()) {
    const checks = getValidationChecks(record, group);
    const packageData = { ...metadata, packageId: record.id, packagePath: record.relative, packageIndex: index + 1, packageTotal: selected.length };
    await publishPlatformEvent(events, { type: "validation.package.started", source: "platform-orchestration", data: packageData });
    if (!checks.length) {
      await publishPlatformEvent(events, { type: "validation.package.skipped", source: "platform-orchestration", data: { ...packageData, reason: "No checks declared for group " + group } });
      continue;
    }
    for (const [checkIndex, script] of checks.entries()) {
      const context = record.id + " :: " + script + " [" + (checkIndex + 1) + "/" + checks.length + "]";
      try { await run(npmCommand, ["--prefix", record.dir, "run", script], root, validationEnvironment, runner, context, events, { ...packageData, checkIndex: checkIndex + 1, checkTotal: checks.length, script }); }
      catch (error) {
        await publishPlatformEvent(events, { type: "validation.package.failed", source: "platform-orchestration", data: { ...packageData, message: error.message } });
        await publishPlatformEvent(events, { type: "validation.failed", source: "platform-orchestration", data: { ...metadata, packageId: record.id, message: error.message } });
        throw error;
      }
    }
    await publishPlatformEvent(events, { type: "validation.package.completed", source: "platform-orchestration", data: packageData });
  }
  const result = Object.freeze({ contractsOnly: false, group, scope, includeDependents, packageId: packageId || null, selected });
  await publishPlatformEvent(events, { type: "validation.completed", source: "platform-orchestration", data: { ...metadata, status: "success", selectedPackageIds: selected.map(item => item.id) } });
  return result;
}
