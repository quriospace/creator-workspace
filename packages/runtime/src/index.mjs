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
      if (!expected || typeof expected.id !== "string" || !Array.isArray(expected.provides) ||
          !expected.provides.every(name => typeof name === "string")) {
        throw new TypeError("Each expected capability requires an id and provided service names.");
      }
      if (expectedById.has(expected.id)) throw new Error("Duplicate declared capability id: " + expected.id);
      if (new Set(expected.provides).size !== expected.provides.length) {
        throw new Error("Capability " + expected.id + " declares duplicate service names.");
      }
      expectedById.set(expected.id, new Set(expected.provides));
    }

    const registeredIds = new Set(declarations.map(declaration => declaration?.id));
    for (const id of expectedById.keys()) {
      if (!registeredIds.has(id)) throw new Error("Declared capability is not registered: " + id);
    }
    for (const id of registeredIds) {
      if (!expectedById.has(id)) throw new Error("Runtime capability is not declared: " + String(id));
    }
  }

  // Capabilities receive only the host-provided service interfaces they need.
  // The host owns the implementations; capabilities must not inspect provider bindings.
  const platformServices = Object.freeze({ ...services });
  const registeredServices = new Map();
  const capabilities = new Map();

  for (const declaration of declarations) {
    if (!declaration || typeof declaration.id !== "string" || typeof declaration.create !== "function") {
      throw new TypeError("Each capability requires an id and create() factory.");
    }
    if (capabilities.has(declaration.id)) throw new Error("Duplicate capability id: " + declaration.id);
    const instance = await declaration.create({
      config: Object.freeze({ ...(declaration.config || {}) }),
      services: platformServices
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
      const missing = [...expected].filter(name => !actualSet.has(name));
      const undeclared = actual.filter(name => !expected.has(name));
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
