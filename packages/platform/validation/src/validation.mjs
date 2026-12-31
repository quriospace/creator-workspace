import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import {
  discoverPackages, selectPackages, discoverApplications, resolveApplication,
  discoverWorkspaces, resolveWorkspace
} from "@creator-workspace/platform-registry";
import { publishPlatformEvent, runPlatformCommand } from "@creator-workspace/platform-foundation";
import { buildApplication } from "@creator-workspace/platform-build";
import { runLiveTests } from "./live-tests.mjs";

const ID = /^[a-z][a-z0-9-]*$/;
const PHASES = new Set(["pre", "live"]);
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
    checks.unshift({ id: "unit-tests", script: "test", required: true });
  }
  const ids = new Set();
  return Object.freeze(checks.map((check, index) => {
    if (!check || typeof check !== "object" || Array.isArray(check) ||
      typeof check.id !== "string" || !ID.test(check.id) || ids.has(check.id) ||
      typeof check.script !== "string" || !check.script.trim() || !manifest.scripts?.[check.script] ||
      typeof check.required !== "boolean" ||
      Object.keys(check).some(key => !["id", "script", "required", "tags"].includes(key)) ||
      (check.tags !== undefined && (!Array.isArray(check.tags) || !check.tags.every(tag => typeof tag === "string" && ID.test(tag)) || new Set(check.tags).size !== check.tags.length))) {
      throw new Error(relative + ": invalid validation check at index " + index + "; checks require a unique id, an existing script, required boolean and unique tags.");
    }
    if (!check.required && !(check.tags || []).length) throw new Error(relative + ": optional validation check " + check.id + " must declare at least one tag.");
    ids.add(check.id);
    return Object.freeze({ id: check.id, script: check.script, required: check.required, tags: Object.freeze([...(check.tags || [])]) });
  }));
}

export function selectValidationChecks(record, { tags = [], all = false } = {}) {
  return Object.freeze((record.validation || []).filter(check =>
    all || check.required || (tags.length > 0 && tags.every(tag => check.tags.includes(tag)))
  ));
}

function environmentFor(environment, platform) {
  const safe = Object.fromEntries(SAFE_ENVIRONMENT.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
  const emptyConfig = platform === "win32" ? "NUL" : "/dev/null";
  safe.NODE_ENV = "test";
  safe.NPM_CONFIG_USERCONFIG = emptyConfig;
  safe.NPM_CONFIG_GLOBALCONFIG = path.join(os.tmpdir(), "cw-validation-global-" + randomUUID() + ".npmrc");
  return safe;
}

function summarize(results) {
  const counts = { passed: 0, failed: 0, blocked: 0, skipped: 0 };
  for (const item of results) counts[item.status] = (counts[item.status] || 0) + 1;
  return Object.freeze({ status: counts.failed || counts.blocked ? "failure" : "success", counts: Object.freeze(counts), results: Object.freeze(results) });
}

async function recordResult(results, item, events) {
  results.push(Object.freeze(item));
  await publishPlatformEvent(events, { type: "validation.check." + (item.status === "passed" ? "completed" : item.status), source: "platform-validation", data: item });
}

async function runScriptCheck({ owner, check, environment, npmCommand, runner, platform, events, results, scope }) {
  const context = { scope, workspaceId: check.workspaceId, ownerId: owner.id, ownerPath: owner.relative || owner.workspacePath || ".", checkId: check.id, executor: "script", script: check.script, required: check.required, tags: check.tags };
  await publishPlatformEvent(events, { type: "validation.check.started", source: "platform-validation", data: context });
  let result;
  try {
    result = runPlatformCommand(npmCommand, ["run", check.script], {
      cwd: owner.dir || owner.root, env: environmentFor(environment, platform),
      encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: platform === "win32"
    }, runner, platform);
  } catch (error) {
    await recordResult(results, { ...context, status: "failed", diagnostic: error?.message || String(error) }, events);
    return;
  }
  for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) {
    if (value && String(value).length) await publishPlatformEvent(events, { type: "validation.check.output", source: "platform-validation", data: { ...context, stream, chunk: String(value) } });
  }
  if (result.error || result.status !== 0) await recordResult(results, { ...context, status: "failed", diagnostic: result.error?.message || "Script exited with code " + result.status }, events);
  else await recordResult(results, { ...context, status: "passed" }, events);
}

async function runNativeCheck({ owner, check, execute, events, results, scope }) {
  const context = { scope, workspaceId: check.workspaceId, ownerId: owner.id, ownerPath: owner.relative || ".", checkId: check.id, executor: check.executor, phase: check.phase, required: check.required };
  await publishPlatformEvent(events, { type: "validation.check.started", source: "platform-validation", data: context });
  try {
    const result = await execute();
    await recordResult(results, {
      ...context,
      status: "passed",
      ...(result?.sourceCommit ? { sourceCommit: result.sourceCommit } : {}),
      ...(result?.data ? { data: result.data } : {})
    }, events);
  } catch (error) {
    await recordResult(results, { ...context, status: "failed", diagnostic: error?.message || String(error) }, events);
  }
}

function appChecks(phase, includeBuild = true) {
  const checks = [];
  if (phase === "pre") checks.push({ id: "application-contract", executor: "contract", phase: "pre", required: true });
  if (phase === "pre" && includeBuild) checks.push({ id: "application-build", executor: "build", phase: "pre", required: true });
  if (phase === "live") checks.push({ id: "live-tests", executor: "live", phase: "live", required: true });
  return checks;
}

async function validatePackageScope({ workspace, packageId, tags = [], all = false, phase = "pre", environment = process.env, npmCommand = "npm", runner, platform = process.platform, events } = {}) {
  const results = [];
  if (phase !== "pre") return { scope: "packages", workspace: workspace.name, selected: [], ...summarize(results) };
  const packages = await discoverPackages({ workspaceRoot: workspace.root });
  const selected = selectPackages(packages, { packageId });
  for (const record of selected) {
    let validation;
    try { validation = parseValidationChecks(record.manifest, record.relative); }
    catch (error) {
      await recordResult(results, { scope: "packages", ownerId: record.id, ownerPath: record.relative, checkId: "validation-declaration", status: "failed", diagnostic: error?.message || String(error) }, events);
      continue;
    }
    const owner = { ...record, validation };
    for (const check of selectValidationChecks(owner, { tags, all })) await runScriptCheck({ owner, check, environment, npmCommand, runner, platform, events, results, scope: "packages" });
  }
  return { scope: "packages", workspace: workspace.name, selected: selected.map(item => item.id), ...summarize(results) };
}

async function validateAppScope({ workspace, appId, tags = [], all = false, phase = "pre", includeBuild = true, profile, sourceCommit, environment = process.env, npmCommand = "npm", runner, platform = process.platform, events } = {}) {
  const available = await discoverApplications({ workspace });
  const selected = appId ? [await resolveApplication({ workspace, selector: appId })] : available;
  if (appId && !selected.length) throw new Error("No applications were discovered in workspace " + workspace.name + ".");
  const results = [];
  for (const app of selected) {
    const owner = { id: app.application.id, dir: app.root, root: app.root, relative: path.relative(workspace.root, app.root).split(path.sep).join("/"), manifest: app.manifest };
    for (const check of appChecks(phase, includeBuild)) {
      if (check.executor === "contract") {
        await recordResult(results, { scope: "apps", ownerId: owner.id, ownerPath: owner.relative, checkId: check.id, executor: check.executor, phase, required: true, status: "passed" }, events);
      } else if (check.executor === "build") {
        await runNativeCheck({ owner, check, events, results, scope: "apps", execute: () => buildApplication({ applicationDirectory: app.root, environment, sourceCommit: sourceCommit ?? environment.SOURCE_COMMIT ?? null, runner, events }) });
      } else if (check.executor === "live") {
        await runNativeCheck({ owner, check, events, results, scope: "apps", execute: () => runLiveTests({ applicationDirectory: app.root, profile, environment, sourceCommit: sourceCommit ?? environment.SOURCE_COMMIT ?? null, events }) });
      }
    }
    if (phase !== "pre") continue;
    let validation;
    try { validation = { ...owner, validation: parseValidationChecks(app.manifest, owner.relative) }; }
    catch (error) {
      await recordResult(results, { scope: "apps", ownerId: owner.id, ownerPath: owner.relative, checkId: "validation-declaration", status: "failed", diagnostic: error?.message || String(error) }, events);
      continue;
    }
    for (const check of selectValidationChecks(validation, { tags, all })) await runScriptCheck({ owner: validation, check, environment, npmCommand, runner, platform, events, results, scope: "apps" });
  }
  return { scope: "apps", workspace: workspace.name, selected: selected.map(item => item.application.id), ...summarize(results) };
}

async function validateWorkspaceScope(options) {
  const { workspace, events } = options, results = [];
  await recordResult(results, { scope: "workspaces", ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "workspace-contract", executor: "contract", required: true, status: "passed" }, events);
  for (const [scope, execute, checkId] of [
    ["packages", () => validatePackageScope(options), "package-discovery"],
    ["apps", () => validateAppScope(options), "app-discovery"]
  ]) {
    try { const result = await execute(); results.push(...result.results); }
    catch (error) { await recordResult(results, { scope, ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId, status: "failed", diagnostic: error.message }, events); }
  }
  return { scope: "workspaces", workspace: workspace.name, ...summarize(results) };
}

export async function createValidationPlan({ scope = "workspaces", workspaceRoot = process.cwd(), workspaceId, packageId, appId, tags = [], all = false, includeBuild = true, phase = "pre" } = {}) {
  if (!["packages", "apps", "workspaces"].includes(scope)) throw new Error("Validation plan scope must be packages, apps or workspaces.");
  if (!PHASES.has(phase) || (phase === "live" && scope === "packages")) throw new Error("Validation plan phase must be pre, or live for apps and workspaces.");
  const workspaces = await discoverWorkspaces({ workspaceRoot });
  const owners = scope === "workspaces" ? (workspaceId ? [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })] : workspaces) : [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })];
  const checks = [];
  for (const workspace of owners) {
    if (scope === "workspaces") checks.push({ scope, workspaceId: workspace.id, ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "workspace-contract", executor: "contract", required: true });
    if ((scope === "packages" || scope === "workspaces") && phase === "pre") {
      let packages;
      try { packages = await discoverPackages({ workspaceRoot: workspace.root }); }
      catch (error) {
        if (scope !== "workspaces") throw error;
        checks.push({ scope: "packages", workspaceId: workspace.id, ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "package-discovery", status: "failed", diagnostic: error?.message || String(error) });
      }
      for (const owner of packages ? selectPackages(packages, { packageId }) : []) {
        try {
          for (const check of selectValidationChecks({ validation: parseValidationChecks(owner.manifest, owner.relative) }, { tags, all })) checks.push({ scope: "packages", workspaceId: workspace.id, ownerId: owner.id, ownerPath: owner.relative, checkId: check.id, executor: "script", script: check.script, required: check.required, tags: check.tags });
        } catch (error) {
          checks.push({ scope: "packages", workspaceId: workspace.id, ownerId: owner.id, ownerPath: owner.relative, checkId: "validation-declaration", status: "failed", diagnostic: error?.message || String(error) });
        }
      }
    }
    if (scope === "apps" || scope === "workspaces") {
      try {
        const apps = await discoverApplications({ workspace });
        for (const app of (appId ? [await resolveApplication({ workspace, selector: appId })] : apps)) {
          const ownerPath = path.relative(workspace.root, app.root).split(path.sep).join("/");
          for (const check of appChecks(phase, includeBuild)) {
            checks.push({ scope: "apps", workspaceId: workspace.id, ownerId: app.application.id, ownerPath, checkId: check.id, executor: check.executor, required: check.required, phase: check.phase });
          }
          if (phase === "pre") try {
            for (const check of selectValidationChecks({ validation: parseValidationChecks(app.manifest, app.application.id) }, { tags, all })) checks.push({ scope: "apps", workspaceId: workspace.id, ownerId: app.application.id, ownerPath, checkId: check.id, executor: "script", script: check.script, required: check.required, tags: check.tags });
          } catch (error) {
            checks.push({ scope: "apps", workspaceId: workspace.id, ownerId: app.application.id, ownerPath, checkId: "validation-declaration", status: "failed", diagnostic: error?.message || String(error) });
          }
        }
      } catch (error) {
        if (scope !== "workspaces") throw error;
        checks.push({ scope: "apps", workspaceId: workspace.id, ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "app-discovery", status: "failed", diagnostic: error?.message || String(error) });
      }
    }
  }
  return Object.freeze({ scope, phase, workspaces: owners.map(item => ({ id: item.id, name: item.name, path: item.workspacePath })), checks: Object.freeze(checks) });
}

async function resolveExecutionOwners(plan, workspaceRoot) {
  const owners = new Map();
  for (const selectedWorkspace of plan.workspaces) {
    const workspace = await resolveWorkspace({ workspaceRoot, selector: selectedWorkspace.id });
    owners.set(workspace.id + ":workspaces:" + workspace.workspacePath, workspace);
    try {
      const packages = await discoverPackages({ workspaceRoot: workspace.root });
      for (const record of packages) owners.set(workspace.id + ":packages:" + record.relative, record);
    } catch {}
    try {
      const applications = await discoverApplications({ workspace });
      for (const app of applications) {
        const relative = path.relative(workspace.root, app.root).split(path.sep).join("/");
        owners.set(workspace.id + ":apps:" + relative, app);
      }
    } catch {}
  }
  return owners;
}

export async function runValidation({
  scope = "packages", workspaceRoot = process.cwd(), workspaceId, packageId, appId,
  tags = [], all = false, phase = "pre", includeBuild = true, profile, sourceCommit,
  environment = process.env, npmCommand = "npm", runner, platform = process.platform, events
} = {}) {
  if (phase === "live" && !profile) throw new Error("Live validation requires an explicit preview or production profile.");
  const plan = await createValidationPlan({
    scope, workspaceRoot, workspaceId, packageId, appId, tags, all, phase, includeBuild
  });
  const owners = await resolveExecutionOwners(plan, workspaceRoot);
  const results = [];
  for (const check of plan.checks) {
    if (check.status === "failed") {
      await recordResult(results, { ...check, status: "failed" }, events);
      continue;
    }
    if (check.executor === "contract") {
      await recordResult(results, { ...check, status: "passed" }, events);
      continue;
    }
    const owner = owners.get(check.workspaceId + ":" + check.scope + ":" + check.ownerPath);
    if (!owner) {
      await recordResult(results, {
        ...check,
        status: "failed",
        diagnostic: "Resolved validation owner could not be loaded for execution."
      }, events);
      continue;
    }
    if (check.executor === "script") {
      await runScriptCheck({
        owner: { ...owner, id: check.ownerId, relative: check.ownerPath, dir: owner.dir || owner.root },
        check: { id: check.checkId, script: check.script, required: check.required, tags: check.tags || [], workspaceId: check.workspaceId },
        environment, npmCommand, runner, platform, events, results, scope: check.scope
      });
    } else if (check.executor === "build") {
      await runNativeCheck({
        owner: { id: check.ownerId, relative: check.ownerPath },
        check: { id: check.checkId, executor: check.executor, phase: check.phase, required: check.required, workspaceId: check.workspaceId },
        events, results, scope: check.scope,
        execute: () => buildApplication({
          applicationDirectory: owner.root,
          environment,
          sourceCommit: sourceCommit ?? environment.SOURCE_COMMIT ?? null,
          runner,
          events
        })
      });
    } else if (check.executor === "live") {
      await runNativeCheck({
        owner: { id: check.ownerId, relative: check.ownerPath },
        check: { id: check.checkId, executor: check.executor, phase: check.phase, required: check.required },
        events, results, scope: check.scope,
        execute: () => runLiveTests({
          applicationDirectory: owner.root,
          profile,
          environment,
          sourceCommit: sourceCommit ?? environment.SOURCE_COMMIT ?? null,
          events
        })
      });
    } else {
      await recordResult(results, {
        ...check,
        status: "failed",
        diagnostic: "Unsupported resolved validation executor: " + String(check.executor)
      }, events);
    }
  }
  if (scope === "workspaces") {
    return {
      scope,
      phase,
      selectedWorkspaces: plan.workspaces.map(item => item.name),
      ...summarize(results)
    };
  }
  const selected = [...new Set([...owners.entries()]
    .filter(([key, owner]) => key.startsWith(plan.workspaces[0]?.id + ":" + scope + ":") &&
      (!packageId || owner.id === packageId) &&
      (!appId || owner.application?.id === appId))
    .map(([, owner]) => scope === "apps" ? owner.application.id : owner.id))];
  return { scope, phase, workspace: plan.workspaces[0]?.name, selected, ...summarize(results) };
}
