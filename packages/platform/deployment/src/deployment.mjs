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
export async function deployApplication({ applicationDirectory = process.cwd(), trustedApplicationDirectory = applicationDirectory, profile, artifactDirectory, environment = process.env, sourceCommit = environment.SOURCE_COMMIT || null, installDependencies = installProviderDependencies, operationId } = {}) {
  if (typeof artifactDirectory !== "string" || !artifactDirectory) throw new Error("Deployment requires a previously built artifact directory.");
  const request = createOperationRequest({ operation: "deploy", applicationDirectory: path.resolve(applicationDirectory), profile, artifactDirectory: path.resolve(artifactDirectory), sourceCommit, environment });
  const startedAt = new Date().toISOString();
  const app = await readApplicationManifest(request.applicationDirectory);
  const trusted = await readApplicationManifest(trustedApplicationDirectory);
  if (app.contract.id !== trusted.contract.id || app.contract.deployment.provider !== trusted.contract.deployment.provider) throw new Error("Trusted deployment package must match the selected application ID and provider.");
  if (app.contract.artifact.directory !== trusted.contract.artifact.directory || app.contract.artifact.entry !== trusted.contract.artifact.entry) throw new Error("Artifact contract differs from the trusted application declaration.");
  if (JSON.stringify(app.contract.deployment.sourceDirectories || []) !== JSON.stringify(trusted.contract.deployment.sourceDirectories || [])) throw new Error("Deployment source contract differs from the trusted application declaration.");
  const selected = resolveProfile(trusted.contract, profile);
  const artifactRoot = request.artifactDirectory, expectedArtifact = path.resolve(trusted.root, trusted.contract.artifact.directory);
  if (artifactRoot !== expectedArtifact) throw new Error("Deployment artifact must be staged at the trusted application's declared artifact directory.");
  const artifact = await inspectArtifact(artifactRoot, { applicationRoot: trusted.root, entry: app.contract.artifact.entry });
  for (const directory of trusted.contract.deployment.sourceDirectories || []) await inspectSourceDirectory(path.resolve(trusted.root, directory), { applicationRoot: trusted.root });
  await verifyArtifactManifest(trusted.root, { application: app.application, sourceCommit, artifactEntry: app.contract.artifact.entry, sourceDirectories: trusted.contract.deployment.sourceDirectories || [], artifactDirectory: trusted.contract.artifact.directory });
  const require = createRequire(trusted.manifestPath), name = trusted.contract.deployment.provider;
  const manifestPath = require.resolve(name + "/package.json"), manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  validateProviderManifest(manifest, name);
  const providerRoot = path.dirname(manifestPath), dependencies = { ...manifest.dependencies, ...manifest.optionalDependencies, ...manifest.devDependencies };
  if (Object.keys(dependencies).length) installDependencies(providerRoot);
  const module = await import(pathToFileURL(require.resolve(name)).href);
  if (typeof module.createDeploymentProvider !== "function") throw new Error("Deployment provider must export createDeploymentProvider().");
  const provider = validateDeploymentProvider(await module.createDeploymentProvider({ applicationDirectory: trusted.root }));
  const context = createOperationContext({ operation: "deploy", application: app.application, profile: selected.name, sourceCommit, applicationRoot: trusted.root, provider: name, providerConfig: selected.config, environment });
  const deployment = await provider.deploy({ ...context, applicationDirectory: trusted.root, artifactDirectory: artifact.directory, profile: selected.name, deploymentConfig: selected.config, environment, application: app.application, sourceCommit, artifact });
  return createOperationResult({ operationId, operation: "deploy", application: app.application, profile: selected.name, sourceCommit, status: "success", startedAt, data: { artifact, deployment } });
}
