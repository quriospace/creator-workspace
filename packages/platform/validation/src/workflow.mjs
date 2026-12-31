import { runValidation } from "./validation.mjs";

function operationResult(operation, result) {
  return Object.freeze({ operation, status: result.status === "failure" ? "failure" : "success", startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), data: { validation: result } });
}

export async function runLocalValidation({ applicationId, ...options } = {}) {
  const result = await runValidation({ scope: "apps", phase: "pre", appId: applicationId, ...options, includeBuild: false });
  return operationResult("test", result);
}

export async function runLiveValidation({ applicationId, ...options } = {}) {
  const result = await runValidation({ scope: "apps", phase: "live", appId: applicationId, ...options });
  return operationResult("test:live", result);
}

export async function runValidationStage({ applicationId, workspaceRoot, environment = process.env, events, operationId, profile, sourceCommit, runner } = {}) {
  const result = await runValidation({ scope: "apps", workspaceRoot, appId: applicationId, environment, events, phase: "pre", profile, sourceCommit, runner });
  return Object.freeze({ operation: "validation:pre", status: result.status === "failure" ? "failure" : "success", operationId, startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), data: { validation: result } });
}
