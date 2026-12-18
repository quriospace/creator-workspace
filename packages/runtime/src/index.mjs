function versionMatches(actual, expected) {
  if (actual === expected) return true;
  if (!expected.startsWith("^")) return false;
  const range = expected.slice(1).split(".").map(Number);
  const found = actual.split(".").map(Number);
  if (range.length !== 3 || found.length !== 3 ||
      [...range, ...found].some(value => !Number.isInteger(value) || value < 0)) return false;
  const [major, minor, patch] = range;
  const [aMajor, aMinor, aPatch] = found;
  if (aMajor !== major) return false;
  if (major > 0) return aMinor > minor || (aMinor === minor && aPatch >= patch);
  if (minor > 0) return aMinor === minor && aPatch >= patch;
  return aMinor === 0 && aPatch === patch;
}

export async function createCapabilityRuntime(declarations, { services = {}, expectedCapabilities } = {}) {
  if (!Array.isArray(declarations)) throw new TypeError("Capability declarations must be an array.");
  if (!services || typeof services !== "object" || Array.isArray(services)) {
    throw new TypeError("Platform services must be an object.");
  }

  let expectedById;
  if (expectedCapabilities !== undefined) {
    if (!Array.isArray(expectedCapabilities)) {
      throw new TypeError("Expected capability metadata must be an array.");
    }
    expectedById = new Map();
    for (const expected of expectedCapabilities) {
      if (!expected || typeof expected.id !== "string" ||
          !Array.isArray(expected.provides) || !expected.provides.every(name => typeof name === "string") ||
          !Array.isArray(expected.requires) || !expected.requires.every(name => typeof name === "string")) {
        throw new TypeError("Each expected capability requires an id, requires, and provides service names.");
      }
      if (expectedById.has(expected.id)) throw new Error("Duplicate declared capability id: " + expected.id);
      if (new Set(expected.provides).size !== expected.provides.length ||
          new Set(expected.requires).size !== expected.requires.length) {
        throw new Error("Capability " + expected.id + " declares duplicate service names.");
      }
      expectedById.set(expected.id, {
        provides: new Set(expected.provides),
        requires: new Set(expected.requires)
      });
    }

    const registeredIds = new Set(declarations.map(declaration => declaration?.id));
    for (const id of expectedById.keys()) {
      if (!registeredIds.has(id)) throw new Error("Declared capability is not registered: " + id);
    }
    for (const id of registeredIds) {
      if (!expectedById.has(id)) throw new Error("Runtime capability is not declared: " + String(id));
    }
  }

  const registeredServices = new Map();
  const capabilities = new Map();

  for (const declaration of declarations) {
    if (!declaration || typeof declaration.id !== "string" || typeof declaration.create !== "function") {
      throw new TypeError("Each capability requires an id and create() factory.");
    }
    if (capabilities.has(declaration.id)) throw new Error("Duplicate capability id: " + declaration.id);

    let capabilityServices = Object.freeze({ ...services });
    if (expectedById) {
      const expected = expectedById.get(declaration.id);
      const missingDependencies = [...expected.requires].filter(name =>
        !Object.prototype.hasOwnProperty.call(services, name)
      );
      if (missingDependencies.length) {
        throw new Error("Capability " + declaration.id + " requires unavailable host services: " + missingDependencies.join(", "));
      }
      capabilityServices = Object.freeze(Object.fromEntries(
        [...expected.requires].map(name => [name, services[name]])
      ));
    }

    const instance = await declaration.create({
      config: Object.freeze({ ...(declaration.config || {}) }),
      services: capabilityServices
    });
    if (!instance || instance.id !== declaration.id || !instance.services || typeof instance.services !== "object") {
      throw new Error("Capability " + declaration.id + " returned an invalid runtime instance.");
    }

    if (expectedById) {
      const expected = expectedById.get(declaration.id);
      const actual = Object.keys(instance.services);
      if (actual.some(name => typeof instance.services[name] !== "function")) {
        throw new TypeError("Capability " + declaration.id + " services must be functions.");
      }
      const actualSet = new Set(actual);
      const missing = [...expected.provides].filter(name => !actualSet.has(name));
      const undeclared = actual.filter(name => !expected.provides.has(name));
      if (missing.length || undeclared.length) {
        throw new Error(
          "Capability " + declaration.id + " runtime services do not match declared provides metadata " +
          "(missing: " + (missing.join(", ") || "none") + "; undeclared: " + (undeclared.join(", ") || "none") + ")."
        );
      }
    }

    capabilities.set(declaration.id, Object.freeze({ id: instance.id, version: instance.version }));
    for (const [name, handler] of Object.entries(instance.services)) {
      if (typeof handler !== "function") throw new TypeError("Capability service " + name + " must be a function.");
      if (registeredServices.has(name)) throw new Error("Capability service is already registered: " + name);
      registeredServices.set(name, handler);
    }
  }

  return Object.freeze({
    capabilities: Object.freeze([...capabilities.values()]),
    has(serviceName) { return registeredServices.has(serviceName); },
    async invoke(serviceName, input) {
      const handler = registeredServices.get(serviceName);
      if (!handler) throw new Error("Capability service is not available: " + serviceName);
      return handler(input);
    }
  });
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
