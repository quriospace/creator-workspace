import path from "node:path";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";

function isValidPackageName(value) {
  const part = /^[a-z0-9][a-z0-9._-]*$/;
  const segments = value.split("/");
  return (segments.length === 1 && part.test(segments[0])) ||
    (segments.length === 2 && segments[0].startsWith("@") &&
      part.test(segments[0].slice(1)) && part.test(segments[1]));
}

export function installProviderDependencies(providerRoot) {
  // npm install can execute arbitrary package lifecycle scripts. Do not let
  // those scripts inherit deployment credentials or other runner secrets.
  const env = Object.fromEntries(
    ["PATH", "HOME", "SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR"]
      .filter(name => process.env[name] !== undefined)
      .map(name => [name, process.env[name]])
  );
  const result = spawnSync("npm", [
    "install", "--prefix", providerRoot, "--no-audit", "--no-fund", "--no-package-lock"
  ], {
    cwd: providerRoot,
    env,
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
  if (typeof providerPackage !== "string" || !isValidPackageName(providerPackage)) {
    throw new Error("Application manifest must declare a valid deployment provider package name.");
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
  const metadata = providerManifest.creatorWorkspaceProvider;
  if (providerManifest.name !== providerPackage || metadata?.contractVersion !== 1 ||
      typeof metadata.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(metadata.id)) {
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
