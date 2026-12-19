import { versionMatches } from "./version.mjs";
import { createCapabilityRuntime } from "./capability-runtime.mjs";

export function validateRuntimeProvider(declaration, { manifest, module, exportName } = {}) {
  const metadata = manifest?.creatorWorkspaceProvider;
  if (!declaration || typeof declaration.provider !== "string" || declaration.provider !== manifest?.name) throw new Error("Runtime provider package does not match the application declaration.");
  if (!metadata || metadata.contractVersion !== 2 || typeof metadata.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(metadata.id)) throw new Error("Runtime provider " + declaration.provider + " does not implement provider contract v2.");
  const runtime = metadata.runtime;
  if (!runtime || runtime.contractVersion !== 1 || !Array.isArray(runtime.exports) || !runtime.exports.includes(exportName)) throw new Error("Runtime provider " + declaration.provider + " does not declare runtime export " + String(exportName) + ".");
  if (!module || typeof module[exportName] !== "function") throw new Error("Runtime provider " + declaration.provider + " is missing declared runtime export " + String(exportName) + ".");
  return module[exportName];
}

export async function createCapabilityRuntimeFromManifest(applicationManifest, packages, options = {}) {
  const contract = applicationManifest?.creatorWorkspace || applicationManifest;
  const declared = contract?.capabilities;
  if (!declared || typeof declared !== "object" || Array.isArray(declared)) {
    throw new TypeError("Application manifest must declare a capability object.");
  }
  if (!packages || typeof packages !== "object" || Array.isArray(packages)) {
    throw new TypeError("Capability package imports must be an object keyed by package name.");
  }

  const packageNames = new Set(Object.values(declared).map(item => item?.package));
  for (const packageName of packageNames) {
    if (typeof packageName !== "string" || !packages[packageName]) {
      throw new Error("Declared capability package is not loaded: " + String(packageName));
    }
  }
  for (const packageName of Object.keys(packages)) {
    if (!packageNames.has(packageName)) throw new Error("Loaded capability package is not declared: " + packageName);
  }

  const declarations = [];
  const expectedCapabilities = [];
  for (const [id, declaration] of Object.entries(declared)) {
    const loaded = packages[declaration.package];
    const metadata = loaded.metadata;
    if (!metadata || metadata.contractVersion !== 1 || metadata.id !== id) {
      throw new Error("Capability package " + declaration.package + " does not match declared capability " + id + ".");
    }
    if (typeof declaration.version !== "string" || typeof loaded.version !== "string" || !versionMatches(loaded.version, declaration.version)) throw new Error("Capability " + id + " installed version " + String(loaded.version) + " does not satisfy " + String(declaration.version) + ".");
    if (typeof metadata.entry !== "string" || typeof loaded.rootExport !== "string" || metadata.entry !== loaded.rootExport) throw new Error("Capability package " + declaration.package + " root export must match its declared runtime entry.");
    if (typeof loaded.create !== "function") {
      throw new TypeError("Capability package " + declaration.package + " must provide a create() factory.");
    }
    const provides = metadata.provides;
    const requires = metadata.requires;
    if (!Array.isArray(provides) || !provides.every(name => typeof name === "string") ||
        !Array.isArray(requires) || !requires.every(name => typeof name === "string")) {
      throw new TypeError("Capability package " + declaration.package + " must declare requires and provides service names.");
    }
    declarations.push({ id, create: loaded.create, config: declaration.config });
    expectedCapabilities.push({ id, requires, provides });
  }

  return createCapabilityRuntime(declarations, { ...options, expectedCapabilities });
}
