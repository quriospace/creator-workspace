import { validatePackages } from "@creator-workspace/platform-orchestration";

export async function runValidationCommand({ options, workspaceRoot, environment = process.env, events }) {
  const safeEnvironment = Object.fromEntries(["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV", "CI", "GITHUB_ACTIONS"].filter(name => typeof environment[name] === "string").map(name => [name, environment[name]]));
  return validatePackages({
    workspaceRoot, group: options.group || "must",
    packageId: options.package,
    includeDependents: !options["skip-dependents"],
    contractsOnly: Boolean(options["contracts-only"]),
    environment: safeEnvironment, events
  });
}
