import { versionMatches } from "./version.mjs";
import { createCapabilityRuntime } from "./capability-runtime.mjs";

export function validateRuntimeProvider(declaration, { manifest, module, exportName } = {}) {
  const metadata = manifest?.creatorWorkspaceProvider;
  if (!declaration || typeof declaration.provider !== "string" || declaration.provider !== manifest?.name) throw new Error("Runtime provider package does not match the application declaration.");
  if (!metadata || metadata.contractVersion !== 2 || typeof metadata.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(metadata.id)) throw new Error("Runtime provider " + declaration.provider + " does not implement provider contract v2.");
  const runtime = metadata.runtime;
  if (!runtime || runtime.contractVersion !== 1 || !Array.isArray(runtime.exports) || !runtime.exports.includes(exportName)) throw new Error("Runtime provider " + declaration.provider + " does not declare runtime export " + String(exportName) + ".");
  if (!Array.isArray(runtime.provides) || !runtime.provides.every(name => typeof name === "string" && name.length) || new Set(runtime.provides).size !== runtime.provides.length) throw new Error("Runtime provider " + declaration.provider + " must declare unique runtime service names.");
  if (!module || typeof module[exportName] !== "function") throw new Error("Runtime provider " + declaration.provider + " is missing declared runtime export " + String(exportName) + ".");
  return module[exportName];
}

async function composeRuntimeProviders(contract, packages, { env, fetcher }) {
  const declared = contract.runtime?.providers || {};
  if (!declared || typeof declared !== "object" || Array.isArray(declared)) throw new TypeError("Application runtime providers must be an object.");
  if (!packages || typeof packages !== "object" || Array.isArray(packages)) throw new TypeError("Runtime provider package imports must be an object keyed by package name.");
  const names = new Set();
  for (const [id, declaration] of Object.entries(declared)) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || !declaration || typeof declaration.provider !== "string" || !declaration.provider) throw new TypeError("Each runtime provider requires a valid id and provider package.");
    names.add(declaration.provider);
  }
  for (const name of names) if (!packages[name]) throw new Error("Declared runtime provider package is not loaded: " + name);
  for (const name of Object.keys(packages)) if (!names.has(name)) throw new Error("Loaded runtime provider package is not declared: " + name);

  const services = {};
  for (const declaration of Object.values(declared)) {
    const loaded = packages[declaration.provider];
    const createRuntimeServices = validateRuntimeProvider(declaration, { manifest: loaded.manifest, module: loaded.module, exportName: "createRuntimeServices" });
    const created = await createRuntimeServices({ config: declaration.config || {}, env, fetcher });
    if (!created || typeof created !== "object" || Array.isArray(created)) throw new TypeError("Runtime provider " + declaration.provider + " must return a service object.");
    const expected = loaded.manifest.creatorWorkspaceProvider.runtime.provides;
    const actual = Object.keys(created);
    if (actual.some(name => typeof created[name] !== "function")) throw new TypeError("Runtime provider " + declaration.provider + " services must be functions.");
    const missing = expected.filter(name => !actual.includes(name));
    const undeclared = actual.filter(name => !expected.includes(name));
    if (missing.length || undeclared.length) throw new Error("Runtime provider " + declaration.provider + " services do not match metadata (missing: " + (missing.join(", ") || "none") + "; undeclared: " + (undeclared.join(", ") || "none") + ").");
    for (const [name, handler] of Object.entries(created)) {
      if (Object.hasOwn(services, name)) throw new Error("Runtime provider service is already registered: " + name);
      services[name] = handler;
    }
  }
  return services;
}

export async function createCapabilityRuntimeFromManifest(applicationManifest, packages, options = {}) {
  const contract = applicationManifest?.creatorWorkspaceApp || applicationManifest;
  const declared = contract?.capabilities;
  if (!declared || typeof declared !== "object" || Array.isArray(declared)) throw new TypeError("Application manifest must declare a capability object.");
  if (!packages || typeof packages !== "object" || Array.isArray(packages)) throw new TypeError("Capability package imports must be an object keyed by package name.");
  const packageNames = new Set(Object.values(declared).map(item => item?.package));
  for (const packageName of packageNames) if (typeof packageName !== "string" || !packages[packageName]) throw new Error("Declared capability package is not loaded: " + String(packageName));
  for (const packageName of Object.keys(packages)) if (!packageNames.has(packageName)) throw new Error("Loaded capability package is not declared: " + packageName);

  const declarations = [], expectedCapabilities = [];
  for (const [id, declaration] of Object.entries(declared)) {
    const loaded = packages[declaration.package];
    const metadata = loaded.metadata || loaded.manifest?.creatorWorkspaceCapability;
    const version = loaded.version || loaded.manifest?.version;
    const rootExport = loaded.rootExport || loaded.manifest?.exports?.["."];
    const create = loaded.create || loaded.module?.createCapability;
    if (loaded.manifest && loaded.manifest.name !== declaration.package) throw new Error("Capability package " + declaration.package + " manifest name does not match its import.");
    if (!metadata || metadata.contractVersion !== 1 || metadata.id !== id) throw new Error("Capability package " + declaration.package + " does not match declared capability " + id + ".");
    if (typeof declaration.version !== "string" || typeof version !== "string" || !versionMatches(version, declaration.version)) throw new Error("Capability " + id + " installed version " + String(version) + " does not satisfy " + String(declaration.version) + ".");
    if (typeof metadata.entry !== "string" || typeof rootExport !== "string" || metadata.entry !== rootExport) throw new Error("Capability package " + declaration.package + " root export must match its declared runtime entry.");
    if (typeof create !== "function") throw new TypeError("Capability package " + declaration.package + " must provide a createCapability() factory.");
    const provides = metadata.provides, requires = metadata.requires;
    if (!Array.isArray(provides) || !provides.every(name => typeof name === "string") || !Array.isArray(requires) || !requires.every(name => typeof name === "string")) throw new TypeError("Capability package " + declaration.package + " must declare requires and provides service names.");
    declarations.push({ id, create, config: declaration.config });
    expectedCapabilities.push({ id, requires, provides });
  }

  const { providers = {}, env = {}, fetcher = fetch, services: injectedServices = {}, ...runtimeOptions } = options;
  if (!env || typeof env !== "object" || Array.isArray(env)) throw new TypeError("Runtime environment must be an object.");
  if (!injectedServices || typeof injectedServices !== "object" || Array.isArray(injectedServices)) throw new TypeError("Injected runtime services must be an object.");
  const providerServices = await composeRuntimeProviders(contract, providers, { env, fetcher });
  for (const [name, handler] of Object.entries(injectedServices)) {
    if (typeof handler !== "function") throw new TypeError("Injected runtime service " + name + " must be a function.");
    if (Object.hasOwn(providerServices, name)) throw new Error("Runtime service is already registered by a provider: " + name);
    providerServices[name] = handler;
  }
  return createCapabilityRuntime(declarations, { ...runtimeOptions, services: providerServices, expectedCapabilities });
}
