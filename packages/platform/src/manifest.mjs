import path from "node:path";
import { access, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { resolveWithin } from "./utilities.mjs";

export const APPLICATION_CONTRACT_VERSION = 1;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

export function validateApplicationManifest(manifest) {
  const contract = manifest?.creatorWorkspace;
  assert(manifest && typeof manifest.name === "string" && manifest.name.length > 0, "Application package.json must declare a package name.");
  assert(manifest && typeof manifest.version === "string", "Application package.json must declare a package version.");
  assert(contract && contract.contractVersion === APPLICATION_CONTRACT_VERSION,
    "Application must declare creatorWorkspace.contractVersion = " + APPLICATION_CONTRACT_VERSION + ".");
  assert(typeof contract.id === "string" && /^[a-z0-9][a-z0-9-]*$/.test(contract.id),
    "creatorWorkspace.id must be a lowercase application identifier.");
  assert(typeof contract.lifecycle === "string" && contract.lifecycle.startsWith("./"),
    "creatorWorkspace.lifecycle must be a relative module path.");
  assert(typeof contract.artifact?.directory === "string" && contract.artifact.directory.length > 0,
    "creatorWorkspace.artifact.directory is required.");
  assert(typeof contract.artifact?.entry === "string" && contract.artifact.entry.length > 0,
    "creatorWorkspace.artifact.entry is required.");
  assert(contract.deployment && typeof contract.deployment.provider === "string",
    "creatorWorkspace.deployment.provider must name a provider package.");
  assert(contract.deployment.config && typeof contract.deployment.config === "object",
    "creatorWorkspace.deployment.config must be a provider configuration object.");
  assert(contract.capabilities && typeof contract.capabilities === "object" && !Array.isArray(contract.capabilities),
    "creatorWorkspace.capabilities must be an object, even when empty.");
  if (contract.data !== undefined) {
    assert(contract.data && typeof contract.data === "object" && !Array.isArray(contract.data), "creatorWorkspace.data must be an object.");
    assert(typeof contract.data.provider === "string" && /^(@[a-z0-9._-]+\/[a-z0-9._-]+|[a-z0-9._-]+)$/.test(contract.data.provider), "creatorWorkspace.data.provider must be a valid package name.");
    assert(typeof contract.data.schema === "string" && /^[a-z][a-z0-9_]{0,62}$/.test(contract.data.schema), "creatorWorkspace.data.schema must be a lowercase PostgreSQL identifier.");
    assert(typeof contract.data.migrations === "string" && contract.data.migrations.startsWith("./"), "creatorWorkspace.data.migrations must be a relative directory path.");
  }
  for (const [id, declaration] of Object.entries(contract.capabilities)) {
    assert(/^[a-z0-9][a-z0-9-]*$/.test(id), "Invalid capability identifier: " + id);
    assert(declaration && typeof declaration.package === "string", "Capability " + id + " must declare its package.");
    assert(typeof declaration.version === "string", "Capability " + id + " must declare an expected version.");
    assert(declaration.config === undefined || (declaration.config && typeof declaration.config === "object" && !Array.isArray(declaration.config)),
      "Capability " + id + " config must be an object.");
  }
  return contract;
}

export async function readApplicationManifest(applicationDirectory) {
  const root = path.resolve(applicationDirectory);
  const manifestPath = path.join(root, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const contract = validateApplicationManifest(manifest);
  const lifecyclePath = resolveWithin(root, contract.lifecycle);
  const artifactDirectory = resolveWithin(root, contract.artifact.directory);
  const declaredEntry = contract.artifact.entry;
  if (path.isAbsolute(declaredEntry) || path.win32.isAbsolute(declaredEntry) || declaredEntry.includes("\\") || declaredEntry.split("/").includes("..")) throw new Error("Application artifact entry must be a normalized relative path without traversal.");
  const artifactEntry = resolveWithin(artifactDirectory, declaredEntry);
  const artifactEntryRelative = path.relative(artifactDirectory, artifactEntry).split(path.sep).join("/");
  if (!artifactEntryRelative || artifactEntryRelative === ".." || artifactEntryRelative.startsWith("../")) throw new Error("Application artifact entry must remain inside its artifact directory.");
  const deploymentConfig = Object.freeze({ ...contract.deployment.config });
  if (deploymentConfig.previewConfigFile !== undefined) {
    assert(typeof deploymentConfig.previewConfigFile === "string" &&
      deploymentConfig.previewConfigFile.startsWith("./") &&
      !path.isAbsolute(deploymentConfig.previewConfigFile) &&
      !path.win32.isAbsolute(deploymentConfig.previewConfigFile),
      "creatorWorkspace.deployment.config.previewConfigFile must be a relative package path.");
    await access(resolveWithin(root, deploymentConfig.previewConfigFile));
  }
  await access(lifecyclePath);
  return Object.freeze({
    root,
    manifestPath,
    manifest,
    contract,
    lifecyclePath,
    artifactDirectory,
    artifactEntry,
    artifactEntryRelative,
    deploymentConfig
  });
}

function versionMatches(actual, expected) {
  if (actual === expected) return true;
  const match = expected.match(/^\^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return false;
  const found = actual.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!found) return false;

  const expectedMajor = Number(match[1]);
  const expectedMinor = Number(match[2]);
  const expectedPatch = Number(match[3]);
  const actualMajor = Number(found[1]);
  const actualMinor = Number(found[2]);
  const actualPatch = Number(found[3]);

  if (actualMajor !== expectedMajor) return false;
  if (expectedMajor > 0) {
    return actualMinor > expectedMinor ||
      (actualMinor === expectedMinor && actualPatch >= expectedPatch);
  }
  if (expectedMinor > 0) {
    return actualMinor === expectedMinor && actualPatch >= expectedPatch;
  }
  return actualMinor === 0 && actualPatch === expectedPatch;
}

export async function resolveApplicationCapabilities(applicationDirectory, contract) {
  const require = createRequire(path.join(path.resolve(applicationDirectory), "package.json"));
  const resolved = {};
  for (const [id, declaration] of Object.entries(contract.capabilities)) {
    let packageManifestPath;
    try {
      packageManifestPath = require.resolve(declaration.package + "/package.json");
    } catch {
      throw new Error("Capability package " + declaration.package + " is not installed for application " + id + ".");
    }
    const packageManifest = JSON.parse(await readFile(packageManifestPath, "utf8"));
    const metadata = packageManifest.creatorWorkspaceCapability;
    assert(typeof metadata?.entry === "string" && metadata.entry.startsWith("./") && !path.isAbsolute(metadata.entry) && !path.win32.isAbsolute(metadata.entry), "Capability " + id + " must declare a relative package entry.");
    assert(typeof packageManifest.exports?.["."] === "string" && packageManifest.exports["."] === metadata.entry, "Capability " + id + " root export must match its declared runtime entry.");
    assert(metadata && metadata.contractVersion === APPLICATION_CONTRACT_VERSION,
      "Capability " + id + " does not implement Creator Workspace capability contract v" + APPLICATION_CONTRACT_VERSION + ".");
    assert(metadata.id === id, "Capability package " + declaration.package + " declares id " + String(metadata.id) + ", expected " + id + ".");
    assert(versionMatches(packageManifest.version, declaration.version),
      "Capability " + id + " version " + packageManifest.version + " does not satisfy " + declaration.version + ".");
    assert(Array.isArray(metadata.requires) && metadata.requires.every(value => typeof value === "string"),
      "Capability " + id + " must declare its required service names.");
    assert(Array.isArray(metadata.provides) && metadata.provides.every(value => typeof value === "string"),
      "Capability " + id + " must declare its provided service names.");
    assert(new Set(metadata.requires).size === metadata.requires.length,
      "Capability " + id + " declares duplicate required service names.");
    assert(new Set(metadata.provides).size === metadata.provides.length,
      "Capability " + id + " declares duplicate provided service names.");
    const packageRoot = path.dirname(packageManifestPath);
    const entry = resolveWithin(packageRoot, metadata.entry);
    await access(entry);
    resolved[id] = Object.freeze({
      id,
      package: declaration.package,
      version: packageManifest.version,
      entry,
      requires: Object.freeze([...metadata.requires]),
      provides: Object.freeze([...metadata.provides]),
      config: Object.freeze({ ...(declaration.config || {}) })
    });
  }
  return Object.freeze(resolved);
}
