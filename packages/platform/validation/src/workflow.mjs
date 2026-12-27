import { runValidation } from "./validation.mjs";
import { runLocalTests, runLiveTests } from "@creator-workspace/platform-testing";

function operationResult(operation, result) {
  return Object.freeze({ operation, status: result.status === "failure" ? "failure" : "success", startedAt: result.startedAt || new Date().toISOString(), completedAt: new Date().toISOString(), data: { validation: result } });
}

export async function runLocalValidation(options = {}) {
  return operationResult("test", await runLocalTests(options));
}

export async function runLiveValidation(options = {}) {
  return operationResult("test:live", await runLiveTests(options));
}

export async function runValidationStage({ applicationId, workspaceRoot, environment = process.env, events, operationId, phase = "pre" } = {}) {
  const result = await runValidation({ scope: "apps", workspaceRoot, appId: applicationId, environment, events });
  return Object.freeze({ operation: "validation:" + phase, status: result.status === "failure" ? "failure" : "success", operationId, startedAt: new Date().toISOString(), completedAt: new Date().toISOString(), data: { validation: result } });
}
