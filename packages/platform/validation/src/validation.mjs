import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import {
  discoverPackages, selectPackages, discoverApplications, resolveApplication,
  discoverWorkspaces, resolveWorkspace
} from "@creator-workspace/platform-registry";
import { createPlatformTask, runPlatformCommand } from "@creator-workspace/platform-foundation";
import { buildApplication } from "@creator-workspace/platform-build";
import { runLiveTests } from "./live-tests.mjs";

const ID = /^[a-z][a-z0-9-]*$/;
const PHASES = new Set(["pre", "live"]);
const SAFE_ENVIRONMENT = ["PATH", "HOME", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS"];
const PLAN_OWNERS = new WeakMap();

function hasScript(scripts, name) {
  return Boolean(scripts && typeof scripts === "object" && !Array.isArray(scripts) &&
    Object.hasOwn(scripts, name) && typeof scripts[name] === "string" && scripts[name].trim());
}

function ownerKey(scope, workspaceId, ownerPath) {
  return workspaceId + ":" + scope + ":" + ownerPath;
}

export function parseValidationChecks(manifest, relative = "package.json") {
  const declared = manifest.creatorWorkspaceValidation;
  if (declared !== undefined && (!declared || typeof declared !== "object" || Array.isArray(declared))) {
    throw new Error(relative + ": creatorWorkspaceValidation must be an object.");
  }
  if (declared !== undefined) {
    const unsupportedProperties = Object.keys(declared).filter(key => key !== "checks");
    if (unsupportedProperties.length) {
      throw new Error(
        relative + ": unsupported creatorWorkspaceValidation properties: " +
        unsupportedProperties.map(key => JSON.stringify(key)).join(", ") +
        "; only checks is supported."
      );
    }
    if (declared.checks !== undefined && !Array.isArray(declared.checks)) {
      throw new Error(relative + ": creatorWorkspaceValidation.checks must be an array when provided.");
    }
  }
  const scripts = manifest.scripts;
  if (scripts !== undefined && (!scripts || typeof scripts !== "object" || Array.isArray(scripts))) {
    throw new Error(relative + ": scripts must be an object.");
  }
  const checks = [...(declared?.checks || [])];
  if (checks.some(check => check?.id === "unit-tests" || check?.script === "test")) {
    throw new Error(relative + ": unit-tests is reserved for the inferred scripts.test check and cannot be declared.");
  }
  if (scripts && Object.hasOwn(scripts, "test")) {
    if (!hasScript(scripts, "test")) {
      throw new Error(relative + ": scripts.test must be a non-empty string.");
    }
    checks.unshift({ id: "unit-tests", script: "test", required: true });
  }
  const ids = new Set();
  return Object.freeze(checks.map((check, index) => {
    if (!check || typeof check !== "object" || Array.isArray(check) ||
      typeof check.id !== "string" || !ID.test(check.id) || ids.has(check.id) ||
      typeof check.script !== "string" || !check.script.trim() || !hasScript(scripts, check.script) ||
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

function environmentFor(environment) {
  const safe = Object.fromEntries(SAFE_ENVIRONMENT.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
  const emptyConfig = "/dev/null";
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

async function recordResult(results, item, task) {
  item = Object.freeze({ ...item, taskId: task.taskId });
  results.push(item);
  const eventData = Object.fromEntries([
    "scope", "workspaceId", "ownerId", "ownerPath", "checkId", "status",
    "reason", "diagnostic", "exitCode", "signal", "durationMs"
  ].filter(key => item[key] !== undefined).map(key => [key, item[key]]));
  await task.publish("validation.check." + (item.status === "passed" ? "completed" : item.status), eventData);
  if (item.status === "failed") {
    await task.fail(new Error(item.diagnostic || "Validation check failed."), {
      status: "failure", diagnostic: item.diagnostic
    });
  } else {
    await task.complete({ status: item.status, reason: item.reason });
  }
}

function scriptFailureDiagnostic(stdout, stderr, status) {
  const output = String(stdout || "") + "\n" + String(stderr || "");
  const failedTest = output.match(/^not ok \d+ - (.+)$/m);
  if (failedTest) {
    const section = output.slice(failedTest.index);
    const blockStart = section.search(/^\s*error:\s*\|-/m);
    let detail = null;
    if (blockStart >= 0) {
      const lines = section.slice(blockStart).split(/\r?\n/).slice(1);
      const details = [];
      for (const line of lines) {
        if (/^\s*(?:code|name|stack|operator):/.test(line)) break;
        if (line.trim()) details.push(line.trim());
      }
      detail = details.find(line => /Expected values|AssertionError:|Error:/.test(line)) ||
        [...details].reverse().find(line => /!==|===/.test(line)) ||
        details.at(-1);
    } else {
      detail = section.match(/^\s*(?:error:\s*)?(?:Expected values? to be|AssertionError:|Error:)(.+)$/m)?.[0]?.trim();
    }
    return "Test failed: " + failedTest[1] + (detail ? " — " + detail : "");
  }
  const tail = String(stderr || stdout || "").trim().split(/\r?\n/).slice(-8).join(" ");
  return tail || "Script exited with code " + status;
}

async function runScriptCheck({ owner, check, environment, npmCommand, runner, task, results, scope }) {
  const startedAt = new Date().toISOString();
  const context = { scope, workspaceId: check.workspaceId, ownerId: owner.id, ownerPath: owner.relative || owner.workspacePath || ".", checkId: check.id, executor: "script", script: check.script, required: check.required, tags: check.tags, startedAt };
  await task.publish({ type: "validation.check.started", source: "platform-validation", data: context });
  let result;
  try {
    result = runPlatformCommand(npmCommand, ["run", check.script], {
      cwd: owner.dir || owner.root, env: environmentFor(environment),
      encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], shell: false
    }, runner);
  } catch (error) {
    const completedAt = new Date().toISOString();
    await recordResult(results, {
      ...context, status: "failed", diagnostic: error?.message || String(error),
      completedAt, durationMs: Date.parse(completedAt) - Date.parse(startedAt)
    }, task);
    return;
  }
  for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) {
    if (value && String(value).length) {
      await task.publish({
        type: "validation.check.output", source: "platform-validation",
        data: { ...context, stream, chunk: String(value) }
      });
    }
  }
  const completedAt = new Date().toISOString();
  const diagnostic = result.error || result.status !== 0
    ? result.error?.message || scriptFailureDiagnostic(result.stdout, result.stderr, result.status)
    : null;
  await recordResult(results, {
    ...context, status: diagnostic ? "failed" : "passed",
    exitCode: result.status ?? null,
    ...(result.signal ? { signal: result.signal } : {}),
    completedAt, durationMs: Date.parse(completedAt) - Date.parse(startedAt),
    ...(diagnostic ? { diagnostic } : {})
  }, task);
}

async function runNativeCheck({ owner, check, execute, task, results, scope }) {
  const startedAt = new Date().toISOString();
  const context = { scope, workspaceId: check.workspaceId, ownerId: owner.id, ownerPath: owner.relative || ".", checkId: check.id, executor: check.executor, phase: check.phase, required: check.required, startedAt };
  await task.publish({ type: "validation.check.started", source: "platform-validation", data: context });
  try {
    const result = await execute();
    const completedAt = new Date().toISOString();
    await recordResult(results, {
      ...context, status: "passed", completedAt,
      durationMs: Date.parse(completedAt) - Date.parse(startedAt),
      ...(result?.sourceCommit ? { sourceCommit: result.sourceCommit } : {}),
      ...(result?.data ? { data: result.data } : {})
    }, task);
  } catch (error) {
    const completedAt = new Date().toISOString();
    await recordResult(results, {
      ...context, status: "failed", completedAt,
      durationMs: Date.parse(completedAt) - Date.parse(startedAt),
      diagnostic: error?.message || String(error)
    }, task);
  }
}

function appChecks(phase, includeBuild = true) {
  const checks = [];
  if (phase === "pre") checks.push({ id: "application-contract", executor: "contract", phase: "pre", required: true });
  if (phase === "live") checks.push({ id: "live-tests", executor: "live", phase: "live", required: true });
  return checks;
}

export async function createValidationPlan({ scope = "workspaces", workspaceRoot = process.cwd(), workspaceId, packageId, appId, tags = [], all = false, includeBuild = true, phase = "pre" } = {}) {
  if (!["packages", "apps", "workspaces"].includes(scope)) throw new Error("Validation plan scope must be packages, apps or workspaces.");
  if (!PHASES.has(phase) || (phase === "live" && scope === "packages")) throw new Error("Validation plan phase must be pre, or live for apps and workspaces.");
  const workspaces = await discoverWorkspaces({ workspaceRoot });
  const owners = scope === "workspaces" ? (workspaceId ? [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })] : workspaces) : [await resolveWorkspace({ workspaceRoot, selector: workspaceId, workspaces })];
  const checks = [];
  const resolvedOwners = new Map();
  const inventory = {
    workspaces: {
      discovered: workspaces.map(item => ({ id: item.id, name: item.name, path: item.workspacePath })),
      selected: owners.map(item => ({ id: item.id, name: item.name, path: item.workspacePath }))
    },
    packages: { discovered: [], selected: [] },
    applications: { discovered: [], selected: [] },
    checks: { planned: [], executed: [] }
  };
  for (const workspace of owners) {
    if (scope === "workspaces") {
      resolvedOwners.set(ownerKey("workspaces", workspace.id, workspace.workspacePath), workspace);
      checks.push({ scope, workspaceId: workspace.id, ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "workspace-contract", executor: "contract", required: true });
      if (phase === "pre") {
        try {
          const declaredChecks = parseValidationChecks(workspace.manifest, path.join(workspace.workspacePath, "package.json"));
          const selectedIds = new Set(selectValidationChecks({ validation: declaredChecks }, { tags, all }).map(check => check.id));
          for (const check of declaredChecks) {
            checks.push({
              scope: "workspaces", workspaceId: workspace.id, ownerId: workspace.id,
              ownerPath: workspace.workspacePath, checkId: check.id,
              ...(selectedIds.has(check.id)
                ? { executor: "script", script: check.script, required: check.required, tags: check.tags }
                : { status: "skipped", reason: "Optional check was not selected; supply matching --tag values or --all." })
            });
          }
        } catch (error) {
          checks.push({
            scope: "workspaces", workspaceId: workspace.id, ownerId: workspace.id,
            ownerPath: workspace.workspacePath, checkId: "validation-declaration",
            status: "failed", diagnostic: error?.message || String(error)
          });
        }
      }

    }
    if ((scope === "packages" || scope === "workspaces") && phase === "pre") {
      let packages;
      try { packages = await discoverPackages({ workspaceRoot: workspace.root }); }
      catch (error) {
        if (scope !== "workspaces") throw error;
        checks.push({ scope: "packages", workspaceId: workspace.id, ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "package-discovery", status: "failed", diagnostic: error?.message || String(error) });
      }
      const availablePackages = packages ? selectPackages(packages) : [];
      const selectedPackages = packages ? selectPackages(packages, { packageId }) : [];
      const packageInventory = availablePackages.map(owner => ({
        id: owner.id,
        name: owner.manifest.name,
        path: owner.relative,
        workspaceId: workspace.id
      }));
      const selectedPackageIds = new Set(selectedPackages.map(owner => owner.id));
      inventory.packages.discovered.push(...packageInventory);
      inventory.packages.selected.push(...packageInventory.filter(item => selectedPackageIds.has(item.id)));
      for (const owner of selectedPackages) {
        resolvedOwners.set(ownerKey("packages", workspace.id, owner.relative), owner);
        try {
          const declaredChecks = parseValidationChecks(owner.manifest, owner.relative);
          const selectedIds = new Set(selectValidationChecks({ validation: declaredChecks }, { tags, all }).map(check => check.id));
          for (const check of declaredChecks) {
            const selected = selectedIds.has(check.id);
            checks.push({
              scope: "packages", workspaceId: workspace.id, ownerId: owner.id,
              ownerPath: owner.relative, checkId: check.id,
              ...(selected
                ? { executor: "script", script: check.script, required: check.required, tags: check.tags }
                : { status: "skipped", reason: "Optional check was not selected; supply matching --tag values or --all." })
            });
          }
        } catch (error) {
          checks.push({ scope: "packages", workspaceId: workspace.id, ownerId: owner.id, ownerPath: owner.relative, checkId: "validation-declaration", status: "failed", diagnostic: error?.message || String(error) });
        }
      }
    }
    if (scope === "apps" || scope === "workspaces") {
      try {
        const discoveredApps = await discoverApplications({ workspace });
        const apps = appId
          ? [await resolveApplication({ workspace, selector: appId, applications: discoveredApps })]
          : discoveredApps;
        const applicationInventory = discoveredApps.map(app => ({
          id: app.application.id,
          name: app.application.name,
          path: path.relative(workspace.root, app.root).split(path.sep).join("/"),
          workspaceId: workspace.id
        }));
        const selectedApplicationIds = new Set(apps.map(app => app.application.id));
        inventory.applications.discovered.push(...applicationInventory);
        inventory.applications.selected.push(...applicationInventory.filter(item => selectedApplicationIds.has(item.id)));
        for (const app of apps) {
          const ownerPath = path.relative(workspace.root, app.root).split(path.sep).join("/");
          resolvedOwners.set(ownerKey("apps", workspace.id, ownerPath), app);
          for (const check of appChecks(phase, includeBuild)) {
            checks.push({ scope: "apps", workspaceId: workspace.id, ownerId: app.application.id, ownerPath, checkId: check.id, executor: check.executor, required: check.required, phase: check.phase });
          }
          if (phase === "pre") try {
            const declaredChecks = parseValidationChecks(app.manifest, app.application.id);
            const selectedIds = new Set(selectValidationChecks({ validation: declaredChecks }, { tags, all }).map(check => check.id));
            for (const check of declaredChecks) {
              const selected = selectedIds.has(check.id);
              checks.push({
                scope: "apps", workspaceId: workspace.id, ownerId: app.application.id,
                ownerPath, checkId: check.id,
                ...(selected
                  ? { executor: "script", script: check.script, required: check.required, tags: check.tags }
                  : { status: "skipped", reason: "Optional check was not selected; supply matching --tag values or --all." })
              });
            }
          } catch (error) {
            checks.push({ scope: "apps", workspaceId: workspace.id, ownerId: app.application.id, ownerPath, checkId: "validation-declaration", status: "failed", diagnostic: error?.message || String(error) });
          }
          if (phase === "pre" && includeBuild) {
            checks.push({ scope: "apps", workspaceId: workspace.id, ownerId: app.application.id, ownerPath, checkId: "application-build", executor: "build", required: true, phase: "pre" });
          }
        }
      } catch (error) {
        if (scope !== "workspaces") throw error;
        checks.push({ scope: "apps", workspaceId: workspace.id, ownerId: workspace.id, ownerPath: workspace.workspacePath, checkId: "app-discovery", status: "failed", diagnostic: error?.message || String(error) });
      }
    }
  }
  inventory.checks.planned = checks.map(check => ({ ...check }));
  const plan = Object.freeze({
    scope,
    phase,
    workspaces: owners.map(item => ({ id: item.id, name: item.name, path: item.workspacePath })),
    checks: Object.freeze(checks),
    inventory: Object.freeze(inventory)
  });
  PLAN_OWNERS.set(plan, resolvedOwners);
  return plan;
}

export async function runValidation({
  scope = "packages", workspaceRoot = process.cwd(), workspaceId, packageId, appId,
  tags = [], all = false, phase = "pre", includeBuild = true, profile, sourceCommit,
  environment = process.env, npmCommand = "npm", runner, events
} = {}) {
  if (phase === "live" && !profile) throw new Error("Live validation requires an explicit preview or production profile.");
  const plan = await createValidationPlan({
    scope, workspaceRoot, workspaceId, packageId, appId, tags, all, phase, includeBuild
  });
  const owners = PLAN_OWNERS.get(plan) || new Map();
  const results = [];
  const executed = [];
  for (const check of plan.checks) {
    const task = events?.child
      ? events.child({ source: "platform-validation" })
      : createPlatformTask({ events, source: "platform-validation" });
    await task.start({
      name: check.scope + ": " + check.ownerId + " / " + check.checkId,
      scope: check.scope, workspaceId: check.workspaceId,
      ownerId: check.ownerId, ownerPath: check.ownerPath, checkId: check.checkId
    });
    if (check.status === "skipped") {
      await recordResult(results, { ...check, status: "skipped" }, task);
      continue;
    }
    if (check.status === "failed") {
      await recordResult(results, { ...check, status: "failed" }, task);
      continue;
    }
    if (check.executor === "contract") {
      executed.push({ ...check });
      await recordResult(results, { ...check, status: "passed" }, task);
      continue;
    }
    const owner = owners.get(ownerKey(check.scope, check.workspaceId, check.ownerPath));
    if (!owner) {
      await recordResult(results, {
        ...check, status: "failed",
        diagnostic: "Resolved validation owner could not be loaded for execution."
      }, task);
      continue;
    }
    if (check.executor === "script") {
      executed.push({ ...check });
      await runScriptCheck({
        owner: { ...owner, id: check.ownerId, relative: check.ownerPath, dir: owner.dir || owner.root },
        check: { id: check.checkId, script: check.script, required: check.required, tags: check.tags || [], workspaceId: check.workspaceId },
        environment, npmCommand, runner, task, results, scope: check.scope
      });
    } else if (check.executor === "build") {
      executed.push({ ...check });
      await runNativeCheck({
        owner: { id: check.ownerId, relative: check.ownerPath },
        check: { id: check.checkId, executor: check.executor, phase: check.phase, required: check.required, workspaceId: check.workspaceId },
        task, results, scope: check.scope,
        execute: () => buildApplication({
          applicationDirectory: owner.root,
          environment,
          sourceCommit: sourceCommit ?? environment.SOURCE_COMMIT ?? null,
          runner,
          events: task.events
        })
      });
    } else if (check.executor === "live") {
      executed.push({ ...check });
      await runNativeCheck({
        owner: { id: check.ownerId, relative: check.ownerPath },
        check: { id: check.checkId, executor: check.executor, phase: check.phase, required: check.required },
        task, results, scope: check.scope,
        execute: () => runLiveTests({
          applicationDirectory: owner.root,
          profile,
          environment,
          sourceCommit: sourceCommit ?? environment.SOURCE_COMMIT ?? null,
          events: task.events
        })
      });
    } else {
      await recordResult(results, {
        ...check, status: "failed",
        diagnostic: "Unsupported resolved validation executor: " + String(check.executor)
      }, task);
    }
  }
  const resultInventory = {
    ...plan.inventory,
    checks: {
      planned: plan.inventory.checks.planned,
      executed: executed.map(check => ({ ...check }))
    }
  };
  if (scope === "workspaces") {
    return {
      scope,
      phase,
      selectedWorkspaces: plan.workspaces.map(item => item.name),
      inventory: resultInventory,
      ...summarize(results)
    };
  }
  const selected = scope === "apps"
    ? [...new Set(plan.checks
      .filter(check => check.scope === "apps" && check.checkId !== "app-discovery")
      .map(check => check.ownerId))]
    : packageId
      ? [packageId]
      : [...new Set([...owners.entries()]
        .filter(([key]) => key.startsWith(plan.workspaces[0]?.id + ":" + scope + ":"))
        .map(([, owner]) => owner.id))];
  return {
    scope,
    phase,
    workspace: plan.workspaces[0]?.name,
    selected,
    inventory: resultInventory,
    ...summarize(results)
  };
}
