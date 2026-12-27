import path from "node:path";
import {
  discoverPackages,
  selectPackages,
  selectValidationChecks,
  discoverApplications,
  resolveApplication,
  discoverWorkspaces,
  resolveWorkspace
} from "@creator-workspace/platform-registry";
import { publishPlatformEvent, runPlatformCommand } from "@creator-workspace/platform-foundation";
import { runLocalTests } from "@creator-workspace/platform-testing";
import { buildApplication } from "@creator-workspace/platform-build";

const SAFE_ENVIRONMENT = ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS"];

function environmentFor(environment, explicit = false) {
  const names = explicit ? Object.keys(environment) : SAFE_ENVIRONMENT;
  const safe = Object.fromEntries(names.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
  safe.NODE_ENV = "test";
  return safe;
}

function summarize(results) {
  const counts = { passed: 0, failed: 0, blocked: 0, skipped: 0 };
  for (const item of results) counts[item.status] = (counts[item.status] || 0) + 1;
  return Object.freeze({
    status: counts.failed || counts.blocked ? "failure" : "success",
    counts: Object.freeze(counts),
    results: Object.freeze(results)
  });
}

async function record(results, item, events) {
  results.push(Object.freeze(item));
  await publishPlatformEvent(events, {
    type: "validation.check." + (item.status === "passed" ? "completed" : item.status),
    source: "platform-orchestration",
    data: item
  });
}

async function runScriptCheck({ record: owner, check, tags, all, environment, npmCommand, runner, platform, events, results, scope }) {
  const explicit = !check.required;
  const context = { scope, ownerId: owner.id, ownerPath: owner.relative || owner.workspacePath || ".", checkId: check.id, script: check.script, tags: check.tags };
  await publishPlatformEvent(events, { type: "validation.check.started", source: "platform-orchestration", data: context });
  const result = runPlatformCommand(npmCommand, ["run", check.script], {
    cwd: owner.dir || owner.root,
    env: environmentFor(environment, explicit),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    shell: platform === "win32"
  }, runner, platform);
  for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) {
    if (value && String(value).length) await publishPlatformEvent(events, {
      type: "validation.check.output",
      source: "platform-orchestration",
      data: { ...context, stream, chunk: String(value) }
    });
  }
  if (result.error || result.status !== 0) {
    await record(results, { ...context, status: "failed", diagnostic: result.error?.message || "Script exited with code " + result.status }, events);
  } else {
    await record(results, { ...context, status: "passed" }, events);
  }
}

function selectedChecks(owner, tags, all) {
  return selectValidationChecks(owner, { tags, all });
}

async function validatePackageScope({ workspace, packageId, includeDependents = false, tags = [], all = false, environment = process.env, npmCommand = "npm", runner, platform = process.platform, events } = {}) {
  const packages = await discoverPackages({ workspaceRoot: workspace.root });
  const selected = selectPackages(packages, { packageId, includeDependents });
  const results = [];
  for (const owner of selected) {
    await record(results, { scope: "packages", ownerId: owner.id, ownerPath: owner.relative, checkId: "package-contract", status: "passed" }, events);
    for (const check of selectedChecks(owner, tags, all)) {
      await runScriptCheck({ record: owner, check, tags, all, environment, npmCommand, runner, platform, events, results, scope: "packages" });
    }
  }
  return { scope: "packages", workspace: workspace.name, selected: selected.map(item => item.id), ...summarize(results) };
}

async function validateAppScope({ workspace, appId, tags = [], all = false, environment = process.env, npmCommand = "npm", runner, platform = process.platform, events } = {}) {
  const available = await discoverApplications({ workspace });
  const selected = appId
    ? [await resolveApplication({ workspace, selector: appId })]
    : available;
  if (appId && !selected.length) throw new Error("No applications were discovered in workspace " + workspace.name + ".");
  const results = [];
  for (const app of selected) {
    const owner = { id: app.application.id, dir: app.root, relative: path.relative(workspace.root, app.root).split(path.sep).join("/"), validation: app.validation };
    await record(results, { scope: "apps", ownerId: owner.id, ownerPath: owner.relative, checkId: "application-contract", status: "passed" }, events);
    for (const [checkId, operation, execute] of [
      ["application-tests", "test", () => runLocalTests({ applicationDirectory: app.root, environment: environmentFor(environment), runner, events })],
      ["application-build", "build", () => buildApplication({ applicationDirectory: app.root, environment, sourceCommit: environment.SOURCE_COMMIT || null, runner, events })]
    ]) {
      await publishPlatformEvent(events, { type: "validation.check.started", source: "platform-orchestration", data: { scope: "apps", ownerId: owner.id, checkId, operation } });
      try {
        await execute();
        await record(results, { scope: "apps", ownerId: owner.id, ownerPath: owner.relative, checkId, operation, status: "passed" }, events);
      } catch (error) {
        await record(results, { scope: "apps", ownerId: owner.id, ownerPath: owner.relative, checkId, operation, status: "failed", diagnostic: error.message }, events);
      }
    }
    for (const check of selectedChecks(owner, tags, all)) {
      await runScriptCheck({ record: owner, check, tags, all, environment, npmCommand, runner, platform, events, results, scope: "apps" });
    }
  }
  return { scope: "apps", workspace: workspace.name, selected: selected.map(item => item.application.id), ...summarize(results) };
}

async function validateWorkspaceScope({ workspace, tags, all, environment, npmCommand, runner, platform, events }) {
  const results = [];
  await record(results, { scope: "workspaces", ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "workspace-contract", status: "passed" }, events);
  try {
    const packages = await validatePackageScope({ workspace, tags, all, environment, npmCommand, runner, platform, events });
    results.push(...packages.results);
  } catch (error) {
    await record(results, { scope: "packages", ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "package-discovery", status: "failed", diagnostic: error.message }, events);
  }
  try {
    const apps = await validateAppScope({ workspace, tags, all, environment, npmCommand, runner, platform, events });
    results.push(...apps.results);
  } catch (error) {
    await record(results, { scope: "apps", ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "app-discovery", status: "failed", diagnostic: error.message }, events);
  }
  return { scope: "workspaces", workspace: workspace.name, ...summarize(results) };
}

/** Build a plan using the same registry discovery and check-selection rules as execution. */
export async function createValidationPlan({ scope = "workspaces", workspaceRoot = process.cwd(), workspaceId, packageId, appId, tags = [], all = false, includeDependents = false } = {}) {
  const workspaces = await discoverWorkspaces({ workspaceRoot });
  const owners = scope === "workspaces"
    ? (workspaceId ? [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })] : workspaces)
    : [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })];
  const checks = [];
  for (const workspace of owners) {
    if (scope === "workspaces") checks.push({ scope, workspace: workspace.name, checkId: "workspace-contract", required: true });
    if (scope === "packages" || scope === "workspaces") {
      const packages = await discoverPackages({ workspaceRoot: workspace.root });
      const selected = selectPackages(packages, { packageId, includeDependents });
      for (const owner of selected) {
        checks.push({ scope: "packages", workspace: workspace.name, ownerId: owner.id, checkId: "package-contract", required: true });
        for (const check of selectedChecks(owner, tags, all)) checks.push({ scope: "packages", workspace: workspace.name, ownerId: owner.id, ...check });
      }
    }
    if (scope === "apps" || scope === "workspaces") {
      const apps = await discoverApplications({ workspace });
      const selected = appId ? [await resolveApplication({ workspace, selector: appId })] : apps;
      for (const owner of selected) {
        checks.push({ scope: "apps", workspace: workspace.name, ownerId: owner.application.id, checkId: "application-contract", required: true });
        checks.push({ scope: "apps", workspace: workspace.name, ownerId: owner.application.id, checkId: "application-tests", required: true });
        checks.push({ scope: "apps", workspace: workspace.name, ownerId: owner.application.id, checkId: "application-build", required: true });
        for (const check of selectedChecks(owner, tags, all)) checks.push({ scope: "apps", workspace: workspace.name, ownerId: owner.application.id, ...check });
      }
    }
  }
  if (!["packages", "apps", "workspaces"].includes(scope)) throw new Error("Validation plan scope must be packages, apps or workspaces.");
  return Object.freeze({ scope, workspaces: owners.map(item => ({ id: item.id, name: item.name, path: item.workspacePath })), checks: Object.freeze(checks) });
}

/** Run package, app or complete workspace validation with one aggregate result. */
export async function runValidation({
  scope = "packages", workspaceRoot = process.cwd(), workspaceId, packageId, appId,
  tags = [], all = false, includeDependents = false, environment = process.env,
  npmCommand = "npm", runner, platform = process.platform, events
} = {}) {
  if (!["packages", "apps", "workspaces"].includes(scope)) throw new Error("Validation scope must be packages, apps or workspaces.");
  if (scope === "workspaces") {
    const workspaces = await discoverWorkspaces({ workspaceRoot });
    const selected = workspaceId
      ? [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })]
      : workspaces;
    const results = [];
    for (const workspace of selected) {
      const result = await validateWorkspaceScope({ workspace, tags, all, environment, npmCommand, runner, platform, events });
      results.push(...result.results);
    }
    return { scope, selectedWorkspaces: selected.map(item => item.name), ...summarize(results) };
  }
  const workspace = await resolveWorkspace({ workspaceRoot, selector: workspaceId });
  if (scope === "packages") return validatePackageScope({ workspace, packageId, includeDependents, tags, all, environment, npmCommand, runner, platform, events });
  return validateAppScope({ workspace, appId, tags, all, environment, npmCommand, runner, platform, events });
}
