import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import {
  readApplicationManifest,
  resolveProfile,
  validateProviderManifest,
  validateDeploymentProvider,
  createOperationRequest,
  createOperationContext,
  createOperationResult
} from "@creator-workspace/platform-contracts";
import { publishPlatformEvent } from "@creator-workspace/platform-foundation";
import { inspectArtifact, inspectSourceDirectory, verifyArtifactManifest } from "@creator-workspace/platform-build";

async function deployApplicationInternal({
  applicationDirectory = process.cwd(),
  profile,
  artifactDirectory,
  environment = process.env,
  sourceCommit = environment.SOURCE_COMMIT || null,
  operationId,
  events,
  dryRun = false
} = {}) {
  if (typeof artifactDirectory !== "string" || !artifactDirectory) {
    throw new Error("Deployment requires a previously built artifact directory.");
  }
  const request = createOperationRequest({
    operation: "deploy",
    applicationDirectory: path.resolve(applicationDirectory),
    profile,
    artifactDirectory: path.resolve(artifactDirectory),
    sourceCommit,
    environment
  });
  const startedAt = new Date().toISOString();
  const app = await readApplicationManifest(request.applicationDirectory);
  const selected = resolveProfile(app.contract, profile);
  const artifactRoot = request.artifactDirectory;
  const expectedArtifact = path.resolve(app.root, app.contract.artifact.directory);
  if (artifactRoot !== expectedArtifact) {
    throw new Error("Deployment artifact must be staged at the trusted application's declared artifact directory.");
  }
  const artifact = await inspectArtifact(artifactRoot, { applicationRoot: app.root, entry: app.contract.artifact.entry });
  for (const directory of app.contract.deployment.sourceDirectories || []) {
    await inspectSourceDirectory(path.resolve(app.root, directory), {
      applicationRoot: app.root
    });
  }
  await verifyArtifactManifest(app.root, {
    application: app.application,
    sourceCommit,
    artifactEntry: app.contract.artifact.entry,
    sourceDirectories: app.contract.deployment.sourceDirectories || [],
    artifactDirectory: app.contract.artifact.directory
  });
  const require = createRequire(app.manifestPath), name = app.contract.deployment.provider;
  const manifestPath = require.resolve(name + "/package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  validateProviderManifest(manifest, name);
  const module = await import(pathToFileURL(require.resolve(name)).href);
  if (typeof module.createDeploymentProvider !== "function") throw new Error("Deployment provider must export createDeploymentProvider().");
  const provider = validateDeploymentProvider(await module.createDeploymentProvider({ applicationDirectory: app.root }));
  const context = createOperationContext({
    operation: "deploy",
    application: app.application,
    profile: selected.name,
    sourceCommit,
    applicationRoot: app.root,
    provider: name,
    providerConfig: selected.config,
    environment
  });
  await publishPlatformEvent(events, {
    type: "operation.started",
    source: "platform-deployment",
    operationId,
    data: {
      operation: "deploy",
      applicationId: app.application.id,
      profile: selected.name
    }
  });
  const deployment = await provider.deploy({
    ...context,
    applicationDirectory: app.root,
    artifactDirectory: artifact.directory,
    profile: selected.name,
    deploymentConfig: selected.config,
    environment,
    application: app.application,
    sourceCommit,
    artifact,
    operationId,
    events,
    dryRun: Boolean(dryRun)
  });
  const operationResult = createOperationResult({
    operationId,
    operation: "deploy",
    application: app.application,
    profile: selected.name,
    sourceCommit,
    status: "success",
    startedAt,
    data: { artifact, deployment }
  });
  await publishPlatformEvent(events, {
    type: "operation.completed",
    source: "platform-deployment",
    operationId,
    data: {
      operation: "deploy",
      applicationId: app.application.id,
      profile: selected.name,
      status: "success"
    }
  });
  return operationResult;
}

/** Preserve the operation exception even if failure-event consumers also fail. */
export async function deployApplication(options = {}) {
  try {
    return await deployApplicationInternal(options);
  } catch (error) {
    try {
      await publishPlatformEvent(options.events, {
        type: "operation.failed",
        source: "platform-deployment",
        operationId: options.operationId,
        data: { operation: "deploy", message: error?.message || String(error) }
      });
    } catch {}
    throw error;
  }
}
