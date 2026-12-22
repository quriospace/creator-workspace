import { validatePackages } from "@creator-workspace/platform-orchestration";

export async function runValidationCommand({ options, workspaceRoot }) {
  const scope = options.scope || "all";
  const result = await validatePackages({
    workspaceRoot,
    variant: options.variant || "all",
    ...(scope === "changed" ? { base: options.base, head: options.head } : {}),
    packageId: options.package,
    runAllPackages: Boolean(options["all-packages"]),
    scope,
    includeDependents: !options["skip-dependents"],
    contractsOnly: Boolean(options["contracts-only"])
  });
  if (result.contractsOnly) {
    process.stdout.write("Validated " + result.packages.length + " package declarations.\\n");
  } else {
    process.stdout.write("Selected " + result.selected.length + " package(s) for " + result.variant +
      (result.packageId ? " and dependents of " + result.packageId : "") + ".\\n");
  }
  return result;
}
