import path from "node:path";
import { pathToFileURL } from "node:url";
import { validatePackages } from "../packages/platform/orchestration/src/package-validation.mjs";

const value = name => {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1];
};

async function main() {
  const root = path.resolve(value("--root") || ".");
  const base = value("--base");
  const head = value("--head");
  const variant = value("--variant") || "must";
  const packageId = value("--package");
  const runAllPackages = process.argv.includes("--all-packages");
  if (Boolean(base) !== Boolean(head)) throw new Error("--base and --head must be supplied together.");
  const result = await validatePackages({
    workspaceRoot: root, base, head, variant, packageId, runAllPackages,
    contractsOnly: process.argv.includes("--contracts-only")
  });
  if (result.contractsOnly) {
    process.stdout.write("Validated " + result.packages.length + " package declarations.\n");
  } else {
    process.stdout.write("Selected " + result.selected.length + " package(s) for " + variant +
      (packageId ? " and dependents of " + packageId : "") + ".\n");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    process.stderr.write((error.stack || String(error)) + "\n");
    process.exitCode = 1;
  });
}
