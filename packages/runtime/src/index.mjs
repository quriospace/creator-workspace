export async function createCapabilityRuntime(declarations, { services = {} } = {}) {
  if (!Array.isArray(declarations)) throw new TypeError("Capability declarations must be an array.");
  if (!services || typeof services !== "object" || Array.isArray(services)) {
    throw new TypeError("Platform services must be an object.");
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
