import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  readApplicationManifest, resolveProfile, resolveWithin,
  createOperationRequest, createOperationResult
} from "@creator-workspace/platform-contracts";
import { publishPlatformEvent, runPlatformCommand } from "@creator-workspace/platform-foundation";

async function runLocalTestsInternal(
  { applicationDirectory = process.cwd(), environment = process.env, runner, operationId, events } = {},
  lifecycle = {}
) {
  const request = createOperationRequest({ operation: "test", applicationDirectory: path.resolve(applicationDirectory), environment });
  const startedAt = new Date().toISOString();
  const app = await readApplicationManifest(request.applicationDirectory);
  const outcomes = [];
  await publishPlatformEvent(events, { type: "operation.started", source: "platform-testing", operationId, data: { operation: "test", applicationId: app.application.id } });
  lifecycle.started = true;
  const script = app.manifest.scripts?.test;
  if (typeof script !== "string" || !script.trim()) throw new Error("Application " + app.application.id + " must declare a package.json test script.");
  const group = "unit-tests";
  await publishPlatformEvent(events, { type: "test.group.started", source: "platform-testing", operationId, data: { applicationId: app.application.id, group } });
  const result = runPlatformCommand("npm", ["run", "test"], {
    cwd: app.root,
    env: { PATH: environment.PATH || "", HOME: environment.HOME || "", NODE_ENV: "test" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  }, runner);
  for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) if (value && String(value).length) await publishPlatformEvent(events, { type: "operation.output", source: "platform-testing", operationId, data: { operation: "test", applicationId: app.application.id, group, stream, chunk: String(value) } });
  if (result.error || result.status !== 0) {
    const error = result.error || new Error("Local test script failed with exit code " + result.status + ".");
    try { await publishPlatformEvent(events, { type: "test.group.failed", source: "platform-testing", operationId, data: { applicationId: app.application.id, group, message: error.message, exitCode: result.status } }); } catch {}
    throw error;
  }
  outcomes.push({ name: group, status: "success" });
  await publishPlatformEvent(events, { type: "test.group.completed", source: "platform-testing", operationId, data: { applicationId: app.application.id, group } });
  const operationResult = createOperationResult({ operationId, operation: "test", application: app.application, status: "success", startedAt, data: { tests: outcomes } });
  await publishPlatformEvent(events, { type: "operation.completed", source: "platform-testing", operationId, data: { operation: "test", applicationId: app.application.id, status: "success" } });
  return operationResult;
}

async function runLiveTestsInternal(
  { applicationDirectory = process.cwd(), profile, environment = process.env, operationId, events } = {},
  lifecycle = {}
) {
  const request = createOperationRequest({ operation: "test:live", applicationDirectory: path.resolve(applicationDirectory), profile, environment });
  const startedAt = new Date().toISOString();
  const app = await readApplicationManifest(request.applicationDirectory);
  const selected = resolveProfile(app.contract, profile);
  const entry = app.contract.tests.live[selected.name];
  if (!entry) throw new Error("Application does not declare live tests for " + profile + ".");
  const appBaseUrlName = app.application.id.toUpperCase().replace(/-/g, "_") + "_APP_BASE_URL";
  const baseUrl = environment.APP_BASE_URL || environment[appBaseUrlName];
  if (typeof baseUrl !== "string" || !/^https:\/\//.test(baseUrl)) throw new Error(appBaseUrlName + " (or APP_BASE_URL) must be an HTTPS deployment URL. For deploy-and-verify, run cw workflow deploy --app " + app.application.id + " --profile " + profile + " so the URL returned by deployment is passed automatically.");
  const modulePath = resolveWithin(app.root, entry, "Live test entry");
  const safeNames = ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS", "APP_BASE_URL", "SOURCE_COMMIT", "CW_EXECUTION_PROFILE"];
  const safeEnvironment = Object.fromEntries(safeNames.filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
  safeEnvironment.APP_BASE_URL = baseUrl;
  await publishPlatformEvent(events, { type: "operation.started", source: "platform-testing", operationId, data: { operation: "test:live", applicationId: app.application.id, profile } });
  lifecycle.started = true;
  const previousEnvironment = { ...process.env };
  for (const name of Object.keys(process.env)) delete process.env[name];
  Object.assign(process.env, safeEnvironment);
  let result;
  try {
    const module = await import(pathToFileURL(modulePath).href), run = module.runLiveTests || module.default;
    if (typeof run !== "function") throw new Error("Live test module must export runLiveTests().");
    result = await run(Object.freeze({ application: app.application, profile, baseUrl, sourceCommit: environment.SOURCE_COMMIT || null, events }));
    if (result?.verified !== true) throw new Error("Live test module did not report verified: true.");
  } catch (error) {
    throw error;
  } finally {
    for (const name of Object.keys(process.env)) delete process.env[name];
    Object.assign(process.env, previousEnvironment);
  }
  const operationResult = createOperationResult({
    operationId, operation: "test:live", application: app.application, profile,
    sourceCommit: environment.SOURCE_COMMIT || null, status: "success", startedAt,
    data: { live: result }
  });
  await publishPlatformEvent(events, { type: "operation.completed", source: "platform-testing", operationId, data: { operation: "test:live", applicationId: app.application.id, status: "success" } });
  return operationResult;
}


async function runWithFailureEvent(operation, options, execute) {
  const lifecycle = { started: false };
  try { return await execute(options, lifecycle); }
  catch (error) {
    if (lifecycle.started) { try { await publishPlatformEvent(options.events, { type: "operation.failed", source: "platform-testing", operationId: options.operationId, data: { operation, message: error?.message || String(error) } }); } catch {} }
    throw error;
  }
}
export function runLocalTests(options = {}) { return runWithFailureEvent("test", options, runLocalTestsInternal); }
export function runLiveTests(options = {}) { return runWithFailureEvent("test:live", options, runLiveTestsInternal); }
