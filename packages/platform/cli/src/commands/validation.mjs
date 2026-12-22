import { validatePackages } from "@creator-workspace/platform-orchestration";

export async function runValidationCommand({ options, workspaceRoot }) {
  const scope = options.scope || "all";
  return validatePackages({
    workspaceRoot,
    variant: options.variant || "all",
    ...(scope === "changed" ? { base: options.base, head: options.head } : {}),
    packageId: options.package,
    runAllPackages: Boolean(options["all-packages"]),
    scope,
    includeDependents: !options["skip-dependents"],
    contractsOnly: Boolean(options["contracts-only"])
  });
}
