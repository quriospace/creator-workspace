import { randomUUID } from "node:crypto";
import { resolveTool } from "@creator-workspace/platform-registry";
import { publishPlatformEvent, runPlatformCommand } from "@creator-workspace/platform-contracts";

const SAFE_ENVIRONMENT = ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "CI", "GITHUB_ACTIONS", "NODE_ENV", "RUNNER_TEMP", "SOURCE_COMMIT", "CW_EXECUTION_PROFILE", "CW_PULL_REQUEST_NUMBER"];

function selectEnvironment(source, names, { test = false } = {}) {
  const selected = Object.fromEntries([...new Set([...SAFE_ENVIRONMENT, ...names])].filter(name =>
    typeof source[name] === "string"
  ).map(name => [name, source[name]]));
  if (test) selected.NODE_ENV = "test";
  return selected;
}

async function publish(events, type, operationId, data) {
  try { await publishPlatformEvent(events, { type, source: "platform-tool-orchestration", operationId, data }); }
  catch (error) {
    if (type !== "operation.failed") throw error;
  }
}

async function runScript({ tool, script, workspaceRoot, environment, runner, platform, events, operationId, operation, step }) {
  await publish(events, "operation.step.started", operationId, { operation, toolId: tool.tool.id, step, script });
  const result = runPlatformCommand("npm", ["--prefix", tool.root, "run", script], {
    cwd: workspaceRoot, env: environment, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"]
  }, runner, platform);
  for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) {
    if (value && String(value).length) {
      await publish(events, "operation.output", operationId, { operation, toolId: tool.tool.id, step, stream, chunk: String(value) });
    }
  }
  if (result.error || result.status !== 0) {
    const message = result.error?.message || (tool.tool.id + " " + script + " exited " + result.status + ".");
    await publish(events, "operation.step.failed", operationId, { operation, toolId: tool.tool.id, step, script, message });
    throw new Error(message, result.error ? { cause: result.error } : undefined);
  }
  await publish(events, "operation.step.completed", operationId, { operation, toolId: tool.tool.id, step, script });
  return result;
}

/** Run a tool-owned prepare, build, deploy and verification lifecycle through the shared command runner. */
export async function deployTool({
  workspaceRoot = process.cwd(), selector, profile, environment = process.env,
  npmCommand = "npm", runner, platform = process.platform, events, onEvent
} = {}) {
  const tool = await resolveTool({ workspaceRoot, selector });
  const contract = tool.contract.deployment;
  if (!contract.profiles.includes(profile)) {
    throw new Error("Tool " + tool.tool.id + " does not support deployment profile " + String(profile) + ".");
  }
  const operation = "tools:deploy";
  const operationId = randomUUID();
  const sourceCommit = environment.SOURCE_COMMIT || null;
  const baseData = { operation, toolId: tool.tool.id, profile, sourceCommit };
  await publish(events, "operation.started", operationId, baseData);
  await onEvent?.({ phase: "started", tool, operation, operationId, profile });
  try {
    if (tool.contract.setupScript) {
      await runScript({
        tool, script: tool.contract.setupScript, workspaceRoot, runner, platform, events, operationId, operation, step: "dependencies",
        environment: selectEnvironment(environment, [], { test: true })
      });
    }
    for (const script of contract.prepareScripts) {
      await runScript({
        tool, script, workspaceRoot, runner, platform, events, operationId, operation, step: "prepare",
        environment: selectEnvironment(environment, [], { test: true })
      });
    }
    const deploymentEnvironment = selectEnvironment(environment, contract.environment);
    const deployed = await runScript({
      tool, script: contract.deployScript, workspaceRoot, runner, platform, events, operationId, operation, step: "deploy",
      environment: deploymentEnvironment
    });
    const outputText = String(deployed.stdout || "") + "\n" + String(deployed.stderr || "");
    const endpoint = outputText.match(/^MCP_ENDPOINT=(https:\/\/[^\s]+)$/m)?.[1] || null;
    if (contract.verifyScript) {
      if (!endpoint) throw new Error("Tool deployment did not return the MCP_ENDPOINT required for verification.");
      await runScript({
        tool, script: contract.verifyScript, workspaceRoot, runner, platform, events, operationId, operation, step: "verify",
        environment: { ...deploymentEnvironment, MCP_ENDPOINT: endpoint }
      });
    }
    const result = Object.freeze({
      operation, status: "success", tool: tool.tool, profile, sourceCommit,
      deployment: Object.freeze({
        endpoint,
        target: environment.CW_PULL_REQUEST_NUMBER ? "pull-request-preview" : profile === "production" ? "production" : "shared-development",
        pullRequestNumber: environment.CW_PULL_REQUEST_NUMBER || null
      })
    });
    await publish(events, "operation.completed", operationId, { ...baseData, status: "success", endpoint });
    await onEvent?.({ phase: "completed", tool, operation, operationId, profile, result });
    return result;
  } catch (error) {
    await publish(events, "operation.failed", operationId, { ...baseData, status: "failure", message: error?.message || String(error) });
    try { await onEvent?.({ phase: "failed", tool, operation, operationId, profile, error }); } catch {}
    throw error;
  }
}

/** Remove only the PR-scoped resources named by the selected tool's cleanup contract. */
export async function cleanupTool({
  workspaceRoot = process.cwd(), selector, pullRequestNumber,
  environment = process.env, runner, platform = process.platform, events, onEvent
} = {}) {
  const tool = await resolveTool({ workspaceRoot, selector });
  const cleanup = tool.contract.cleanup;
  if (!cleanup) throw new Error("Tool " + tool.tool.id + " does not declare a cleanup operation.");
  const number = Number(pullRequestNumber);
  if (!Number.isSafeInteger(number) || number < 1) throw new Error("Tool cleanup requires a positive --pull-request number.");
  const operation = "tools:cleanup";
  const operationId = randomUUID();
  const baseData = { operation, toolId: tool.tool.id, pullRequestNumber: number };
  await publish(events, "operation.started", operationId, baseData);
  await onEvent?.({ phase: "started", tool, operation, operationId, profile: "preview" });
  try {
    const result = runPlatformCommand("npm", ["--prefix", tool.root, "run", cleanup.script], {
      cwd: workspaceRoot,
      env: selectEnvironment({ ...environment, CW_PULL_REQUEST_NUMBER: String(number) }, cleanup.environment),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"]
    }, runner, platform);
    for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) {
      if (value && String(value).length) await publish(events, "operation.output", operationId, {
        operation, toolId: tool.tool.id, step: "cleanup", stream, chunk: String(value)
      });
    }
    if (result.error || result.status !== 0) {
      throw new Error(result.error?.message || "Tool cleanup exited " + result.status + ".", result.error ? { cause: result.error } : undefined);
    }
    const value = Object.freeze({ operation, status: "success", tool: tool.tool, pullRequestNumber: number });
    await publish(events, "operation.completed", operationId, { ...baseData, status: "success" });
    await onEvent?.({ phase: "completed", tool, operation, operationId, profile: "preview", result: value });
    return value;
  } catch (error) {
    await publish(events, "operation.failed", operationId, { ...baseData, status: "failure", message: error?.message || String(error) });
    try { await onEvent?.({ phase: "failed", tool, operation, operationId, profile: "preview", error }); } catch {}
    throw error;
  }
}
