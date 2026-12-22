import { randomUUID } from "node:crypto";
import { resolveApplication } from "@creator-workspace/platform-registry";
import { buildApplication } from "@creator-workspace/platform-build";
import { deployApplication } from "@creator-workspace/platform-deployment";
import { runLocalTests, runLiveTests } from "@creator-workspace/platform-testing";
import { runMigrations } from "@creator-workspace/platform-migrations";

const OPERATIONS = Object.freeze({
  test: runLocalTests,
  build: buildApplication,
  deploy: deployApplication,
  "test:live": runLiveTests,
  "migrate:plan": options => runMigrations({ ...options, mode: "plan" }),
  "migrate:apply": options => runMigrations({ ...options, mode: "apply" })
});

const WORKFLOWS = Object.freeze({
  deploy: Object.freeze({
    stages: Object.freeze({
      prepare: Object.freeze(["test", "build"]),
      deploy: Object.freeze(["deploy"]),
      verify: Object.freeze(["test:live"])
    }),
    order: Object.freeze(["prepare", "deploy", "verify"])
  }),
  migrate: Object.freeze({
    stages: Object.freeze({
      plan: Object.freeze(["migrate:plan"]),
      apply: Object.freeze(["migrate:apply"])
    }),
    order: Object.freeze(["plan", "apply"])
  })
});

/** Return the canonical ordered operations for a named workflow stage. */
export function planWorkflowStages({ workflow, stage = "all", operation } = {}) {
  const definition = WORKFLOWS[workflow];
  if (!definition) throw new Error("Unsupported application workflow: " + String(workflow));
  if (workflow === "migrate") {
    if (!["plan", "apply"].includes(operation)) throw new Error("Migration workflow requires an explicit plan or apply operation.");
    if (stage !== "all" && stage !== operation) throw new Error("Migration workflow stage must match the explicit " + operation + " operation.");
    return definition.stages[operation];
  }
  if (stage === "all") return Object.freeze(definition.order.flatMap(name => definition.stages[name]));
  const selected = definition.stages[stage];
  if (!selected) throw new Error("Unsupported " + workflow + " workflow stage: " + stage);
  return selected;
}

/**
 * Execute a named application workflow or one of its security-separated stages.
 * The caller owns authorization and credential injection; this package only coordinates operations.
 */
export async function runApplicationWorkflow({
  workflow,
  stage = "all",
  operation,
  workspaceRoot = process.cwd(),
  selector,
  profile,
  artifactDirectory,
  environment = process.env,
  sourceCommit = environment.SOURCE_COMMIT || null,
  onEvent
} = {}) {
  const application = await resolveApplication({ workspaceRoot, selector });
  if (workflow === "migrate" && !application.contract.migrations) {
    throw new Error("Selected application does not declare database migrations.");
  }
  const plan = planWorkflowStages({ workflow, stage, operation });
  const results = [];
  const operationEnvironment = { ...environment };
  for (const name of plan) {
    const operationId = randomUUID();
    const options = {
      applicationDirectory: application.root,
      profile,
      artifactDirectory: artifactDirectory || application.artifactDirectory,
      environment: operationEnvironment,
      sourceCommit,
      operationId
    };
    await onEvent?.({ phase: "started", application, workflow, stage, operation: name, operationId });
    try {
      const result = await OPERATIONS[name](options);
      if (name === "deploy" && result?.data?.deployment?.url) operationEnvironment.APP_BASE_URL = result.data.deployment.url;
      await onEvent?.({ phase: "completed", application, workflow, stage, operation: name, operationId, result });
      results.push(Object.freeze({ operation: name, operationId, result }));
    } catch (error) {
      await onEvent?.({ phase: "failed", application, workflow, stage, operation: name, operationId, error });
      throw error;
    }
  }
  return Object.freeze({
    workflow,
    stage,
    application: application.application,
    profile: profile || null,
    sourceCommit,
    status: "success",
    results: Object.freeze(results)
  });
}

