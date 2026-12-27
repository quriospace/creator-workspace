import { runValidation, createValidationPlan } from "@creator-workspace/platform-orchestration";

function tags(value) {
  if (!value) return [];
  const result = value.split(",").map(item => item.trim()).filter(Boolean);
  if (!result.length || new Set(result).size !== result.length) throw new Error("--tag must contain unique comma-separated tag names.");
  return result;
}

export async function runValidationCommand({ mode, options, workspaceRoot, environment = process.env, events }) {
  const selectedTags = tags(options.tag);
  const validationEnvironment = { ...environment };
  if (mode === "plan") {
    return createValidationPlan({
      scope: options.scope || "workspaces",
      workspaceRoot,
      workspaceId: options.workspace,
      packageId: options.package,
      appId: options.app,
      tags: selectedTags,
      all: Boolean(options.all),
      includeDependents: Boolean(options["include-dependents"])
    });
  }
  return runValidation({
    scope: mode,
    workspaceRoot,
    workspaceId: options.workspace,
    packageId: options.package,
    appId: options.app,
    tags: selectedTags,
    all: Boolean(options.all),
    includeDependents: Boolean(options["include-dependents"]),
    environment: validationEnvironment,
    events
  });
}
