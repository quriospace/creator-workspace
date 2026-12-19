import path from "node:path";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { readApplicationManifest } from "./manifest.mjs";
import { inspectArtifact } from "./utilities.mjs";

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
  providerRoot: trustedProviderRoot,
  installDependencies = installProviderDependencies,
  skipDependencyInstall = false
}) {
  if (typeof providerPackage !== "string" || !isValidPackageName(providerPackage)) {
    throw new Error("Application manifest must declare a valid deployment provider package name.");
  }

  let providerRoot;
  let providerManifestPath;
  let providerRequire;
  if (trustedProviderRoot !== undefined) {
    providerRoot = path.resolve(trustedProviderRoot);
    providerManifestPath = path.join(providerRoot, "package.json");
    providerRequire = createRequire(providerManifestPath);
  } else {
    const applicationRequire = createRequire(path.join(path.resolve(applicationDirectory), "package.json"));
    try {
      providerManifestPath = applicationRequire.resolve(providerPackage + "/package.json");
    } catch {
      throw new Error("Deployment provider " + providerPackage + " is not installed for this application.");
    }
    providerRoot = path.dirname(providerManifestPath);
    providerRequire = applicationRequire;
  }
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
  if (Object.keys(dependencies).length && !skipDependencyInstall) await installDependencies(providerRoot);

  const packageExport = providerManifest.exports?.["."];
  const trustedEntry = typeof packageExport === "string"
    ? packageExport
    : packageExport?.import || packageExport?.default;
  if (trustedProviderRoot !== undefined && typeof trustedEntry !== "string") {
    throw new Error("Trusted deployment provider must declare a string root export.");
  }
  const providerEntry = trustedProviderRoot !== undefined
    ? providerRequire.resolve(trustedEntry)
    : providerRequire.resolve(providerPackage);
  const providerModule = await import(pathToFileURL(providerEntry).href);
  if (typeof providerModule.createDeploymentProvider !== "function") {
    throw new Error("Deployment provider must export createDeploymentProvider().");
  }
  return providerModule.createDeploymentProvider({ applicationDirectory: path.resolve(applicationDirectory) });
}

export async function deployApplicationArtifact({
  applicationDirectory,
  deploymentEnvironment,
  environment = process.env,
  provider
}) {
  if (!["preview", "production"].includes(deploymentEnvironment)) {
    throw new Error("Artifact deployment environment must be preview or production.");
  }
  if (!provider || typeof provider.deploy !== "function") {
    throw new Error("A trusted deployment provider is required.");
  }
  const app = await readApplicationManifest(applicationDirectory);
  const artifact = await inspectArtifact(app.artifactDirectory, {
    applicationRoot: app.root,
    entry: app.artifactEntryRelative
  });
  const application = Object.freeze({
    id: app.contract.id,
    name: app.manifest.name,
    version: app.manifest.version
  });
  const deployment = await provider.deploy({
    applicationDirectory: app.root,
    artifactDirectory: app.artifactDirectory,
    deploymentConfig: app.deploymentConfig,
    deploymentEnvironment,
    environment,
    application
  });
  return Object.freeze({
    application,
    source: Object.freeze({ commit: typeof environment.SOURCE_COMMIT === "string" ? environment.SOURCE_COMMIT : null }),
    artifact,
    results: Object.freeze({ deployment })
  });
}
