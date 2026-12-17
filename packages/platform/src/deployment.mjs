import path from "node:path";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

function installProviderDependencies(providerRoot) {
  const result = spawnSync("npm", [
    "install", "--prefix", providerRoot, "--no-audit", "--no-fund", "--no-package-lock"
  ], {
    cwd: providerRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error("Deployment provider dependency installation failed with exit code " + result.status + ".");
  }
}

export async function loadDeploymentProvider({
  applicationDirectory,
  providerPackage,
  installDependencies = installProviderDependencies
}) {
  if (typeof providerPackage !== "string" || !providerPackage.trim()) {
    throw new Error("Application manifest must declare a deployment provider package.");
  }

  const require = createRequire(path.join(path.resolve(applicationDirectory), "package.json"));
  let providerManifestPath;
  try {
    providerManifestPath = require.resolve(providerPackage + "/package.json");
  } catch {
    throw new Error("Deployment provider " + providerPackage + " is not installed for this application.");
  }

  const providerRoot = path.dirname(providerManifestPath);
  const providerManifest = JSON.parse(await readFile(providerManifestPath, "utf8"));
  if (providerManifest.name !== providerPackage ||
      providerManifest.creatorWorkspaceProvider?.contractVersion !== 1) {
    throw new Error("Deployment provider " + providerPackage + " does not implement provider contract v1.");
  }

  const dependencies = {
    ...providerManifest.dependencies,
    ...providerManifest.optionalDependencies,
    ...providerManifest.devDependencies
  };
  if (Object.keys(dependencies).length) await installDependencies(providerRoot);

  const providerEntry = require.resolve(providerPackage);
  const providerModule = await import(pathToFileURL(providerEntry).href);
  if (typeof providerModule.createDeploymentProvider !== "function") {
    throw new Error("Deployment provider must export createDeploymentProvider().");
  }
  return providerModule.createDeploymentProvider({ applicationDirectory: path.resolve(applicationDirectory) });
}
