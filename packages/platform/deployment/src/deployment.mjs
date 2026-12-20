import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { readApplicationManifest, resolveProfile, validateProviderManifest, validateDeploymentProvider, createOperationRequest, createOperationContext, createOperationResult } from "@creator-workspace/platform-contracts";
import { inspectArtifact, inspectSourceDirectory, verifyArtifactManifest } from "@creator-workspace/platform-build";

export function installProviderDependencies(providerRoot, runner = spawnSync) {
  const env = {};
  for (const key of ["PATH", "HOME", "SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR"]) if (process.env[key] !== undefined) env[key] = process.env[key];
  const result = runner("npm", ["install", "--prefix", providerRoot, "--no-audit", "--no-fund", "--no-package-lock"], { cwd: providerRoot, env, encoding: "utf8", stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Deployment provider dependency installation failed with exit code " + result.status + ".");
}
export async function deployApplication({ applicationDirectory = process.cwd(), profile, artifactDirectory, environment = process.env, sourceCommit = environment.SOURCE_COMMIT || null, installDependencies = installProviderDependencies, operationId } = {}) {
  if (typeof artifactDirectory !== "string" || !artifactDirectory) throw new Error("Deployment requires a previously built artifact directory.");
  const request = createOperationRequest({ operation: "deploy", applicationDirectory: path.resolve(applicationDirectory), profile, artifactDirectory: path.resolve(artifactDirectory), sourceCommit, environment });
  const startedAt = new Date().toISOString();
  const app = await readApplicationManifest(request.applicationDirectory);
  const selected = resolveProfile(app.contract, profile);
  const artifactRoot = request.artifactDirectory, expectedArtifact = path.resolve(app.root, app.contract.artifact.directory);
  if (artifactRoot !== expectedArtifact) throw new Error("Deployment artifact must be staged at the trusted application's declared artifact directory.");
  const artifact = await inspectArtifact(artifactRoot, { applicationRoot: app.root, entry: app.contract.artifact.entry });
  for (const directory of app.contract.deployment.sourceDirectories || []) await inspectSourceDirectory(path.resolve(app.root, directory), { applicationRoot: app.root });
  await verifyArtifactManifest(app.root, { application: app.application, sourceCommit, artifactEntry: app.contract.artifact.entry, sourceDirectories: app.contract.deployment.sourceDirectories || [], artifactDirectory: app.contract.artifact.directory });
  const require = createRequire(app.manifestPath), name = app.contract.deployment.provider;
  const manifestPath = require.resolve(name + "/package.json"), manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  validateProviderManifest(manifest, name);
  const providerRoot = path.dirname(manifestPath), dependencies = { ...manifest.dependencies, ...manifest.optionalDependencies, ...manifest.devDependencies };
  if (Object.keys(dependencies).length) installDependencies(providerRoot);
  const module = await import(pathToFileURL(require.resolve(name)).href);
  if (typeof module.createDeploymentProvider !== "function") throw new Error("Deployment provider must export createDeploymentProvider().");
  const provider = validateDeploymentProvider(await module.createDeploymentProvider({ applicationDirectory: app.root }));
  const context = createOperationContext({ operation: "deploy", application: app.application, profile: selected.name, sourceCommit, applicationRoot: app.root, provider: name, providerConfig: selected.config, environment });
  const deployment = await provider.deploy({ ...context, applicationDirectory: app.root, artifactDirectory: artifact.directory, profile: selected.name, deploymentConfig: selected.config, environment, application: app.application, sourceCommit, artifact });
  return createOperationResult({ operationId, operation: "deploy", application: app.application, profile: selected.name, sourceCommit, status: "success", startedAt, data: { artifact, deployment } });
}
