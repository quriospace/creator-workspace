import path from "node:path";
import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { realpathSync } from "node:fs";

import {
  readApplicationManifest,
  resolveWithin,
  createOperationRequest,
  createArtifactDescriptor,
  createOperationResult,
  publishPlatformEvent,
  runPlatformCommand
} from "@creator-workspace/platform-contracts";

const MANIFEST_NAME = ".creator-workspace/artifact.json";
function buildEnv(allowed, sourceCommit, supplied) {
  const result = {};
  for (const key of ["PATH", "HOME", "SystemRoot", "TEMP", "TMP", "TMPDIR", "NODE_ENV"]) {
    if (supplied[key] !== undefined) result[key] = supplied[key];
  }
  for (const key of allowed || []) if (typeof supplied[key] === "string") result[key] = supplied[key];
  if (sourceCommit) result.SOURCE_COMMIT = sourceCommit;
  return result;
}
const digest = value => createHash("sha256").update(value).digest("hex");
async function walkFiles(directory, base = directory) {
  const files = [];
  for (const name of await readdir(directory)) {
    if (
      [".git", "node_modules", ".wrangler", ".dev.vars"].includes(name) ||
      name === ".env" ||
      name.startsWith(".env.")
    ) {
      throw new Error(
        "Artifact contains prohibited path: " +
        path.relative(base, path.join(directory, name))
      );
    }
    const target = path.join(directory, name), stat = await lstat(target);
    if (stat.isSymbolicLink()) throw new Error("Artifact must not contain symbolic links.");
    if (stat.isDirectory()) files.push(...await walkFiles(target, base));
    else if (stat.isFile()) files.push(path.relative(base, target).split(path.sep).join("/"));
    else throw new Error("Artifact contains an unsupported filesystem entry.");
  }
  return files.sort();
}
async function hashFiles(root, files) {
  const result = [];
  for (const file of [...files].sort()) {
    const absolute = resolveWithin(root, file, "Artifact manifest file " + JSON.stringify(file));
    const stat = await lstat(absolute);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Artifact manifest entry must be a regular file: " + file);
    result.push({ path: file, sha256: digest(await readFile(absolute)) });
  }
  return result;
}
export async function inspectArtifact(directory, { applicationRoot, entry = "index.html" } = {}) {
  const appRoot = path.resolve(applicationRoot || path.dirname(path.resolve(directory)));
  const root = resolveWithin(appRoot, path.relative(appRoot, path.resolve(directory)), "Artifact directory");
  const stat = await lstat(root);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Artifact directory must be a real directory.");
  resolveWithin(root, entry, "Artifact entry");
  const files = await walkFiles(root);
  if (!files.includes(entry)) throw new Error("Artifact is missing declared entry: " + entry);
  return createArtifactDescriptor({ directory: root, entry, files });
}
export async function inspectSourceDirectory(directory, { applicationRoot } = {}) {
  const requestedAppRoot = path.resolve(applicationRoot);
  const appRoot = realpathSync(requestedAppRoot);
  const relativeDirectory = path.relative(requestedAppRoot, path.resolve(directory));
  const root = resolveWithin(requestedAppRoot, relativeDirectory, "Deployment source directory");
  const stat = await lstat(root);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Deployment source path must be a real directory.");
  const files = await walkFiles(root, appRoot);
  return Object.freeze({ directory: root, files: Object.freeze(files) });
}
export async function writeArtifactManifest(app, artifact, deploymentSources, sourceCommit) {
  const applicationRoot = realpathSync(path.resolve(app.root));
  const payload = {
    contractVersion: 1,
    application: { id: app.application.id, name: app.application.name, version: app.application.version },
    sourceCommit: sourceCommit || null,
    artifact: { entry: artifact.entry, files: await hashFiles(artifact.directory, artifact.files) },
    sourceDirectories: []
  };
  for (const source of deploymentSources) {
    const directory = path.relative(applicationRoot, source.directory).split(path.sep).join("/");
    payload.sourceDirectories.push({ directory, files: await hashFiles(applicationRoot, source.files) });
  }
  payload.sourceDirectories.sort((a, b) => a.directory.localeCompare(b.directory));
  const manifest = { ...payload, digest: digest(JSON.stringify(payload)) };
  const manifestPath = resolveWithin(app.root, MANIFEST_NAME, "Artifact manifest");
  await mkdir(path.dirname(manifestPath), { recursive: true, mode: 0o700 });
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n", { encoding: "utf8", mode: 0o600 });
  return manifest;
}
export async function verifyArtifactManifest(applicationRoot, {
  application,
  sourceCommit = null,
  artifactEntry,
  sourceDirectories = [],
  artifactDirectory = "dist"
} = {}) {
  const root = realpathSync(path.resolve(applicationRoot));
  const manifestPath = resolveWithin(root, MANIFEST_NAME, "Artifact manifest");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const { digest: expectedDigest, ...payload } = manifest;
  if (
    manifest.contractVersion !== 1 ||
    typeof expectedDigest !== "string" ||
    digest(JSON.stringify(payload)) !== expectedDigest
  ) {
    throw new Error("Artifact manifest integrity check failed.");
  }
  const expectedApplication = {
    id: application.id,
    name: application.name,
    version: application.version
  };
  if (
    JSON.stringify(manifest.application) !== JSON.stringify(expectedApplication) ||
    manifest.sourceCommit !== (sourceCommit || null)
  ) {
    throw new Error(
      "Artifact manifest application identity or source revision does not match the deployment request."
    );
  }
  if (manifest.artifact?.entry !== artifactEntry || !Array.isArray(manifest.artifact.files)) {
    throw new Error("Artifact manifest does not match the declared artifact entry.");
  }
  const artifactRoot = resolveWithin(root, artifactDirectory, "Artifact directory");
  const actualArtifact = await hashFiles(artifactRoot, await walkFiles(artifactRoot));
  if (JSON.stringify(actualArtifact) !== JSON.stringify(manifest.artifact.files)) {
    throw new Error("Artifact files or hashes differ from the build manifest.");
  }
  const declared = [...sourceDirectories].sort();
  const recorded = (manifest.sourceDirectories || []).map(item => item.directory).sort();
  if (JSON.stringify(declared) !== JSON.stringify(recorded)) {
    throw new Error("Artifact manifest source directories differ from the trusted application contract.");
  }
  for (const item of manifest.sourceDirectories || []) {
    const actual = await hashFiles(root, await walkFiles(resolveWithin(root, item.directory, "Deployment source directory"), root));
    if (JSON.stringify(actual) !== JSON.stringify(item.files)) {
      throw new Error(
        "Deployment source files or hashes differ from the build manifest: " + item.directory
      );
    }
  }
  return Object.freeze(manifest);
}
async function buildApplicationInternal(options = {}, lifecycle = {}) {
  const {
  applicationDirectory = process.cwd(),
  environment = process.env,
  sourceCommit = environment.SOURCE_COMMIT || null,
  runner,
  operationId,
  events
  } = options;
  const request = createOperationRequest({
    operation: "build",
    applicationDirectory: path.resolve(applicationDirectory),
    sourceCommit,
    environment
  });
  const startedAt = new Date().toISOString();
  const app = await readApplicationManifest(request.applicationDirectory);
  const command = app.contract.build;
  await publishPlatformEvent(events, {
    type: "operation.started",
    source: "platform-build",
    operationId,
    data: { operation: "build", applicationId: app.application.id }
  });
  lifecycle.started = true;
  const result = runPlatformCommand(command.command, command.args || [], {
    cwd: app.root,
    env: buildEnv(command.environment, sourceCommit, environment),
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  for (const [stream, value] of [["stdout", result.stdout], ["stderr", result.stderr]]) {
    if (!value || !String(value).length) continue;
    await publishPlatformEvent(events, {
      type: "operation.output",
      source: "platform-build",
      operationId,
      data: {
        operation: "build",
        applicationId: app.application.id,
        stream,
        chunk: String(value)
      }
    });
  }
  if (result.error || result.status !== 0) {
    const error = result.error ||
      new Error("Application build failed with exit code " + result.status + ".");
    await publishPlatformEvent(events, {
      type: "operation.failed",
      source: "platform-build",
      operationId,
      data: {
        operation: "build",
        applicationId: app.application.id,
        message: error.message,
        exitCode: result.status
      }
    });
    throw error;
  }
  const baseArtifact = await inspectArtifact(app.artifactDirectory, { applicationRoot: app.root, entry: app.contract.artifact.entry });
  const deploymentSources = [];
  for (const directory of app.contract.deployment.sourceDirectories || []) {
    const sourcePath = resolveWithin(app.root, directory, "Deployment source directory");
    deploymentSources.push(
      await inspectSourceDirectory(sourcePath, { applicationRoot: app.root })
    );
  }
  const artifact = createArtifactDescriptor({ ...baseArtifact, metadata: { deploymentSources } });
  await writeArtifactManifest(app, baseArtifact, deploymentSources, sourceCommit);
  const operationResult = createOperationResult({
    operationId,
    operation: "build",
    application: app.application,
    sourceCommit,
    status: "success",
    startedAt,
    data: { artifact, artifactManifest: MANIFEST_NAME }
  });
  await publishPlatformEvent(events, {
    type: "operation.completed",
    source: "platform-build",
    operationId,
    data: { operation: "build", applicationId: app.application.id, status: "success" }
  });
  return operationResult;
}


export async function buildApplication(options = {}) {
  let started = false;
  const lifecycle = { get started() { return started; }, set started(value) { started = value; } };
  try { return await buildApplicationInternal(options, lifecycle); }
  catch (error) {
    if (started) { try { await publishPlatformEvent(options.events, { type: "operation.failed", source: "platform-build", operationId: options.operationId, data: { operation: "build", message: error?.message || String(error) } }); } catch {} }
    throw error;
  }
}
