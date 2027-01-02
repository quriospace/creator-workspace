import path from "node:path";
import { randomUUID } from "node:crypto";
import { resolveApplication } from "@creator-workspace/platform-registry";
import { deployApplication } from "@creator-workspace/platform-deployment";
import { runLiveValidation, runValidationStage } from "@creator-workspace/platform-validation";
import { runMigrations } from "@creator-workspace/platform-migrations";
import { publishPlatformEvent, resolveSourceCommit } from "@creator-workspace/platform-foundation";

const OPERATIONS = Object.freeze({
  "validation:pre": runValidationStage,
  deploy: deployApplication,
  "validation:live": runLiveValidation,
  "migrate:plan": options => runMigrations({ ...options, mode: "plan" }),
  "migrate:apply": options => runMigrations({ ...options, mode: "apply" })
});
async function publishFailureEvent(events, input) {
  try { await publishPlatformEvent(events, input); } catch {}
}

export function resolveWorkflowArtifactDirectory(applicationRoot, artifactDirectory) {
  return artifactDirectory
    ? path.resolve(applicationRoot, artifactDirectory)
    : undefined;
}

export function applyDeploymentUrl(environment, application, result) {
  const deployedUrl = result?.data?.deployment?.url;
  if (!deployedUrl) return;
  environment.APP_BASE_URL = deployedUrl;
  environment[application.application.id.toUpperCase().replace(/-/g, "_") + "_APP_BASE_URL"] = deployedUrl;
}

const WORKFLOWS = Object.freeze({
  deploy: Object.freeze({
    stages: Object.freeze({
      prepare: Object.freeze(["validation:pre"]),
      deploy: Object.freeze(["deploy"]),
      verify: Object.freeze(["validation:live"])
    }),
    order: Object.freeze(["prepare", "deploy", "verify"])
  }),
  migrate: Object.freeze({
    stages: Object.freeze({
      plan: Object.freeze(["migrate:plan"]),
      apply: Object.freeze(["validation:pre", "migrate:apply"])
    }),
    order: Object.freeze(["plan", "apply"])
  })
});

export function planWorkflowStages({ workflow, stage = "all", operation, dryRun = false } = {}) {
  const definition = WORKFLOWS[workflow];
  if (!definition) throw new Error("Unsupported application workflow: " + String(workflow));
  if (workflow === "migrate") {
    if (!["plan", "apply"].includes(operation)) throw new Error("Migration workflow requires an explicit plan or apply operation.");
    if (stage !== "all" && stage !== operation) throw new Error("Migration workflow stage must match the explicit " + operation + " operation.");
    return definition.stages[operation];
  }
  if (dryRun && workflow === "deploy" && stage === "verify") {
    throw new Error("A dry-run deployment cannot run live verification because no deployment is uploaded.");
  }
  if (stage === "all") {
    const order = dryRun && workflow === "deploy" ? ["prepare", "deploy"] : definition.order;
    return Object.freeze(order.flatMap(name => definition.stages[name]));
  }
  const selected = definition.stages[stage];
  if (!selected) throw new Error("Unsupported " + workflow + " workflow stage: " + stage);
  return selected;
}

/** Coordinate a named workflow while publishing events through the caller-owned platform event bus. */
export async function runApplicationWorkflow({
  workflow, stage = "all", operation, dryRun = false, workspaceRoot = process.cwd(), selector, profile, artifactDirectory,
  environment = process.env, sourceCommit = null, onEvent, events, operationHandlers = OPERATIONS
} = {}) {
  const application = await resolveApplication({ workspaceRoot, selector });
  sourceCommit ??= resolveSourceCommit({ applicationRoot: application.root, environment });
  if (workflow === "migrate" && !application.contract.migrations) throw new Error("Selected application does not declare database migrations.");
  const plan = planWorkflowStages({ workflow, stage, operation, dryRun });
  const results = [];
  const operationEnvironment = { ...environment };
  await publishPlatformEvent(events, { type: "workflow.started", source: "platform-orchestration", data: { workflow, stage, dryRun: Boolean(dryRun), applicationId: application.application.id, operations: plan } });
  try {
    for (const name of plan) {
      const operationId = randomUUID();
      const task = typeof events?.child === "function"
        ? events.child({ source: "platform-orchestration" })
        : null;
      await task?.start({ name, workflow, stage, applicationId: application.application.id });
      const operationEvents = task?.events || events;
      const options = {
        applicationDirectory: application.root,
        applicationId: application.application.id,
        workspaceRoot,
        profile,
        artifactDirectory: resolveWorkflowArtifactDirectory(application.root, artifactDirectory) || application.artifactDirectory,
        environment: operationEnvironment,
        sourceCommit,
        operationId,
        events: operationEvents,
        ...(name === "deploy" ? { dryRun: Boolean(dryRun) } : {}),
      };
      await publishPlatformEvent(operationEvents, { type: "workflow.operation.started", source: "platform-orchestration", operationId, data: { workflow, stage, operation: name, applicationId: application.application.id } });
      await onEvent?.({ phase: "started", taskId: task?.taskId, application, workflow, stage, operation: name, operationId, sourceCommit });
      try {
        const execute = operationHandlers[name];
        if (typeof execute !== "function") throw new Error("No workflow executor is registered for " + name + ".");
        const result = await execute(options);
        if (result?.status === "failure") throw new Error(name + " validation stage failed.");
        if (name === "deploy") applyDeploymentUrl(operationEnvironment, application, result);
        await publishPlatformEvent(operationEvents, { type: "workflow.operation.completed", source: "platform-orchestration", operationId, data: { workflow, stage, operation: name, applicationId: application.application.id, status: result.status } });
        await onEvent?.({ phase: "completed", taskId: task?.taskId, application, workflow, stage, operation: name, operationId, result, sourceCommit });
        await task?.complete({ operation: name, operationId, status: result.status || "success" });
        results.push(Object.freeze({ operation: name, operationId, result }));
      } catch (error) {
        await publishFailureEvent(operationEvents, { type: "workflow.operation.failed", source: "platform-orchestration", operationId, data: { workflow, stage, operation: name, applicationId: application.application.id, message: error?.message || String(error) } });
        try { await onEvent?.({ phase: "failed", taskId: task?.taskId, application, workflow, stage, operation: name, operationId, error, sourceCommit }); } catch {}
        try { await task?.fail(error, { operation: name, operationId }); } catch {}
        throw error;
      }
    }
    const workflowResult = Object.freeze({ workflow, stage, application: application.application, profile: profile || null, sourceCommit, dryRun: Boolean(dryRun), status: "success", results: Object.freeze(results) });
    await publishPlatformEvent(events, { type: "workflow.completed", source: "platform-orchestration", data: { workflow, stage, applicationId: application.application.id, status: "success" } });
    return workflowResult;
  } catch (error) {
    await publishFailureEvent(events, { type: "workflow.failed", source: "platform-orchestration", data: { workflow, stage, applicationId: application.application.id, message: error?.message || String(error) } });
    throw error;
  }
}
