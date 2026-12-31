import path from "node:path";
import {
  discoverPackages, selectPackages, discoverApplications, resolveApplication,
  discoverWorkspaces, resolveWorkspace
} from "@creator-workspace/platform-registry";
import { publishPlatformEvent, runPlatformCommand } from "@creator-workspace/platform-foundation";
import { buildApplication } from "@creator-workspace/platform-build";
import { runLiveTests } from "@creator-workspace/platform-testing";
import { validatePackageManifest } from "@creator-workspace/platform-contracts";

const ID = /^[a-z][a-z0-9-]*$/;
const PHASES = new Set(["pre", "post", "live"]);
const SAFE_ENVIRONMENT = ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS"];

export function parseValidationChecks(manifest, relative = "package.json") {
  const declared = manifest.creatorWorkspaceValidation;
  if (declared !== undefined && (!declared || typeof declared !== "object" || Array.isArray(declared) || !Array.isArray(declared.checks))) {
    throw new Error(relative + ": creatorWorkspaceValidation.checks must be an array.");
  }
  const checks = [...(declared?.checks || [])];
  if (checks.some(check => check?.id === "unit-tests" || check?.script === "test")) {
    throw new Error(relative + ": unit-tests is reserved for the inferred scripts.test check and cannot be declared.");
  }
  if (manifest.scripts?.test) {
    checks.unshift({ id: "unit-tests", script: "test", required: true, phase: "pre" });
  }
  const ids = new Set();
  return Object.freeze(checks.map((check, index) => {
    if (!check || typeof check !== "object" || Array.isArray(check) ||
      typeof check.id !== "string" || !ID.test(check.id) || ids.has(check.id) ||
      typeof check.script !== "string" || !check.script.trim() || !manifest.scripts?.[check.script] ||
      typeof check.required !== "boolean" ||
      (check.executor !== undefined && check.executor !== "script") ||
      (check.phase !== undefined && !["pre", "post", "both"].includes(check.phase)) ||
      (check.tags !== undefined && (!Array.isArray(check.tags) || !check.tags.every(tag => typeof tag === "string" && ID.test(tag)) || new Set(check.tags).size !== check.tags.length))) {
      throw new Error(relative + ": invalid validation check at index " + index + "; checks require a unique id, an existing script, required boolean, script executor, optional phase and unique tags.");
    }
    if (!check.required && !(check.tags || []).length) throw new Error(relative + ": optional validation check " + check.id + " must declare at least one tag.");
    ids.add(check.id);
    return Object.freeze({ id: check.id, script: check.script, executor: "script", required: check.required, phase: check.phase || "pre", tags: Object.freeze([...(check.tags || [])]) });
  }));
}

export function selectValidationChecks(record, { tags = [], all = false, phase = "pre" } = {}) {
  return Object.freeze((record.validation || []).filter(check =>
    (check.phase === "both" || check.phase === phase) &&
    (all || check.required || (tags.length > 0 && tags.every(tag => check.tags.includes(tag))))
  ));
}

function environmentFor(environment) {
  const names = SAFE_ENVIRONMENT;
  const safe = Object.fromEntries(names.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
  safe.NODE_ENV = "test";
  return safe;
}

function summarize(results) {
  const counts = { passed: 0, failed: 0, blocked: 0, skipped: 0 };
  for (const item of results) counts[item.status] = (counts[item.status] || 0) + 1;
  return Object.freeze({ status: counts.failed || counts.blocked ? "failure" : "success", counts: Object.freeze(counts), results: Object.freeze(results) });
}

async function record(results, item, events) {
  results.push(Object.freeze(item));
  await publishPlatformEvent(events, { type: "validation.check." + (item.status === "passed" ? "completed" : item.status), source: "platform-validation", data: item });
}

async function runScriptCheck({ owner, check, environment, npmCommand, runner, platform, events, results, scope }) {
  const context = { scope, ownerId: owner.id, ownerPath: owner.relative || owner.workspacePath || ".", checkId: check.id, executor: "script", script: check.script, phase: check.phase, tags: check.tags };
  await publishPlatformEvent(events, { type: "validation.check.started", source: "platform-validation", data: context });
  let result;
  try {
    result = runPlatformCommand(npmCommand, ["run", check.script], {
      cwd: owner.dir || owner.root, env: environmentFor(environment),
      encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: platform === "win32"
    }, runner, platform);
  } catch (error) {
    await record(results, { ...context, status: "failed", diagnostic: error?.message || String(error) }, events);
    return;
  }
  for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) {
    if (value && String(value).length) await publishPlatformEvent(events, { type: "validation.check.output", source: "platform-validation", data: { ...context, stream, chunk: String(value) } });
  }
  if (result.error || result.status !== 0) await record(results, { ...context, status: "failed", diagnostic: result.error?.message || "Script exited with code " + result.status }, events);
  else await record(results, { ...context, status: "passed" }, events);
}

async function runNativeCheck({ owner, check, execute, events, results, scope }) {
  const context = { scope, ownerId: owner.id, ownerPath: owner.relative || ".", checkId: check.id, executor: check.executor, phase: check.phase };
  await publishPlatformEvent(events, { type: "validation.check.started", source: "platform-validation", data: context });
  try {
    const result = await execute();
    await record(results, { ...context, status: "passed", ...(result?.data ? { data: result.data } : {}) }, events);
  } catch (error) {
    await record(results, { ...context, status: "failed", diagnostic: error?.message || String(error) }, events);
  }
}

function appChecks(app, phase, includeBuild = true) {
  const checks = [];
  if (phase === "pre") checks.push({ id: "application-contract", executor: "contract", phase: "pre", required: true });
  if (phase === "pre" && includeBuild) checks.push({ id: "application-build", executor: "build", phase: "pre", required: true });
  if (phase === "live") checks.push({ id: "live-tests", executor: "live", phase: "live", required: true });
  return checks;
}

async function validatePackageScope({ workspace, packageId, includeDependents = false, tags = [], all = false, phase = "pre", environment = process.env, npmCommand = "npm", runner, platform = process.platform, events } = {}) {
  const packages = await discoverPackages({ workspaceRoot: workspace.root });
  const selected = selectPackages(packages, { packageId, includeDependents }), results = [];
  for (const record of selected) {
    const contractCheck = { scope: "packages", ownerId: record.id, ownerPath: record.relative, checkId: "package-contract", executor: "contract" };
    try {
      validatePackageManifest(record.manifest);
      await recordCheck(results, { ...contractCheck, status: "passed" }, events);
    } catch (error) {
      await recordCheck(results, { ...contractCheck, status: "failed", diagnostic: error?.message || String(error) }, events);
      continue;
    }
    let validation;
    try { validation = parseValidationChecks(record.manifest, record.relative); }
    catch (error) {
      await recordCheck(results, { scope: "packages", ownerId: record.id, ownerPath: record.relative, checkId: "validation-declaration", status: "failed", diagnostic: error?.message || String(error) }, events);
      continue;
    }
    const owner = { ...record, validation };
    for (const check of selectValidationChecks(owner, { tags, all, phase })) await runScriptCheck({ owner, check, environment, npmCommand, runner, platform, events, results, scope: "packages" });
  }
  return { scope: "packages", workspace: workspace.name, selected: selected.map(item => item.id), ...summarize(results) };
}

async function recordCheck(results, item, events) {
  results.push(Object.freeze(item));
  await publishPlatformEvent(events, { type: "validation.check." + (item.status === "passed" ? "completed" : item.status), source: "platform-validation", data: item });
}

async function validateAppScope({ workspace, appId, tags = [], all = false, phase = "pre", includeBuild = true, profile, environment = process.env, npmCommand = "npm", runner, platform = process.platform, events } = {}) {
  const available = await discoverApplications({ workspace });
  const selected = appId ? [await resolveApplication({ workspace, selector: appId })] : available;
  if (appId && !selected.length) throw new Error("No applications were discovered in workspace " + workspace.name + ".");
  const results = [];
  for (const app of selected) {
    const owner = { id: app.application.id, dir: app.root, root: app.root, relative: path.relative(workspace.root, app.root).split(path.sep).join("/"), manifest: app.manifest };
    let validation;
    try { validation = { ...owner, validation: parseValidationChecks(app.manifest, owner.relative) }; }
    catch (error) {
      await recordCheck(results, { scope: "apps", ownerId: owner.id, ownerPath: owner.relative, checkId: "validation-declaration", status: "failed", diagnostic: error?.message || String(error) }, events);
      continue;
    }
    for (const check of appChecks(app, phase, includeBuild)) {
      if (check.executor === "contract") {
        await recordCheck(results, { scope: "apps", ownerId: owner.id, ownerPath: owner.relative, checkId: check.id, executor: check.executor, phase, status: "passed" }, events);
      } else if (check.executor === "build") {
        await runNativeCheck({ owner, check, events, results, scope: "apps", execute: () => buildApplication({ applicationDirectory: app.root, environment, sourceCommit: environment.SOURCE_COMMIT || null, runner, events }) });
      } else if (check.executor === "live") {
        await runNativeCheck({ owner, check, events, results, scope: "apps", execute: () => runLiveTests({ applicationDirectory: app.root, profile, environment, operationId: undefined, events }) });
      }
    }
    for (const check of selectValidationChecks(validation, { tags, all, phase })) await runScriptCheck({ owner: validation, check, environment, npmCommand, runner, platform, events, results, scope: "apps" });
  }
  return { scope: "apps", workspace: workspace.name, selected: selected.map(item => item.application.id), ...summarize(results) };
}

async function validateWorkspaceScope(options) {
  const { workspace, events } = options, results = [];
  await recordCheck(results, { scope: "workspaces", ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "workspace-contract", executor: "contract", status: "passed" }, events);
  for (const [scope, execute, checkId] of [
    ["packages", () => validatePackageScope(options), "package-discovery"],
    ["apps", () => validateAppScope(options), "app-discovery"]
  ]) {
    try { const result = await execute(); results.push(...result.results); }
    catch (error) { await recordCheck(results, { scope, ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId, status: "failed", diagnostic: error.message }, events); }
  }
  return { scope: "workspaces", workspace: workspace.name, ...summarize(results) };
}

export async function createValidationPlan({ scope = "workspaces", workspaceRoot = process.cwd(), workspaceId, packageId, appId, tags = [], all = false, includeDependents = false, includeBuild = true, phase = "pre" } = {}) {
  if (!["packages", "apps", "workspaces"].includes(scope)) throw new Error("Validation plan scope must be packages, apps or workspaces.");
  const workspaces = await discoverWorkspaces({ workspaceRoot });
  const owners = scope === "workspaces" ? (workspaceId ? [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })] : workspaces) : [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })];
  const checks = [];
  for (const workspace of owners) {
    if (scope === "workspaces") checks.push({ scope, workspace: workspace.name, checkId: "workspace-contract", executor: "contract", required: true });
    if (scope === "packages" || scope === "workspaces") {
      const packages = await discoverPackages({ workspaceRoot: workspace.root });
      for (const owner of selectPackages(packages, { packageId, includeDependents })) {
        checks.push({ scope: "packages", workspace: workspace.name, ownerId: owner.id, checkId: "package-contract", executor: "contract", required: true });
        for (const check of selectValidationChecks({ validation: parseValidationChecks(owner.manifest, owner.relative) }, { tags, all, phase })) checks.push({ scope: "packages", workspace: workspace.name, ownerId: owner.id, ...check });
      }
    }
    if (scope === "apps" || scope === "workspaces") {
      const apps = await discoverApplications({ workspace });
      for (const app of (appId ? [await resolveApplication({ workspace, selector: appId })] : apps)) {
        if (phase === "pre") {
          checks.push({ scope: "apps", workspace: workspace.name, ownerId: app.application.id, checkId: "application-contract", executor: "contract", required: true, phase });
          if (includeBuild) checks.push({ scope: "apps", workspace: workspace.name, ownerId: app.application.id, checkId: "application-build", executor: "build", required: true, phase });
        }
        if (phase === "live") checks.push({ scope: "apps", workspace: workspace.name, ownerId: app.application.id, checkId: "live-tests", executor: "live", required: true, phase });
        for (const check of selectValidationChecks({ validation: parseValidationChecks(app.manifest, app.application.id) }, { tags, all, phase })) checks.push({ scope: "apps", workspace: workspace.name, ownerId: app.application.id, ...check });
      }
    }
  }
  return Object.freeze({ scope, phase, workspaces: owners.map(item => ({ id: item.id, name: item.name, path: item.workspacePath })), checks: Object.freeze(checks) });
}

export async function runValidation({
  scope = "packages", workspaceRoot = process.cwd(), workspaceId, packageId, appId,
  tags = [], all = false, includeDependents = false, phase = "pre", includeBuild = true, profile,
  environment = process.env, npmCommand = "npm", runner, platform = process.platform, events
} = {}) {
  if (!["packages", "apps", "workspaces"].includes(scope)) throw new Error("Validation scope must be packages, apps or workspaces.");
  if (!PHASES.has(phase)) throw new Error("Validation phase must be pre, post or live.");
  if (phase === "live" && !profile) throw new Error("Live validation requires an explicit preview or production profile.");
  const options = { tags, all, phase, includeBuild, profile, environment, npmCommand, runner, platform, events, includeDependents };
  if (scope === "workspaces") {
    const workspaces = await discoverWorkspaces({ workspaceRoot });
    const selected = workspaceId ? [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })] : workspaces;
    const results = [];
    for (const workspace of selected) results.push(...(await validateWorkspaceScope({ ...options, workspace })).results);
    return { scope, phase, selectedWorkspaces: selected.map(item => item.name), ...summarize(results) };
  }
  const workspace = await resolveWorkspace({ workspaceRoot, selector: workspaceId });
  if (scope === "packages") return validatePackageScope({ ...options, workspace, packageId });
  return validateAppScope({ ...options, workspace, appId });
}
