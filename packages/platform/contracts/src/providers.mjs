import { PLATFORM_CONTRACT_VERSION, PlatformError } from "./operations.mjs";

function object(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(label + " must be an object.");
  return value;
}
export function validateProviderManifest(manifest, expectedName) {
  const metadata = manifest?.creatorWorkspaceProvider;
  if (manifest?.name !== expectedName || metadata?.contractVersion !== PLATFORM_CONTRACT_VERSION || typeof metadata.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(metadata.id)) {
    throw new PlatformError("Provider " + expectedName + " does not implement provider contract v2.", { code: "PROVIDER_CONTRACT_INVALID", category: "contract" });
  }
  return metadata;
}
export function validateDeploymentProvider(provider) {
  object(provider, "Deployment provider");
  if (typeof provider.deploy !== "function") throw new PlatformError("Deployment provider must implement deploy().", { code: "PROVIDER_METHOD_MISSING", category: "contract" });
  for (const method of ["status", "rollback"]) if (provider[method] !== undefined && typeof provider[method] !== "function") throw new PlatformError("Deployment provider " + method + " must be a function.", { code: "PROVIDER_METHOD_INVALID", category: "contract" });
  return provider;
}
export function validateMigrationProvider(provider) {
  object(provider, "Migration provider");
  if (typeof provider.withLock !== "function") throw new PlatformError("Migration provider must implement withLock().", { code: "PROVIDER_METHOD_MISSING", category: "contract" });
  return provider;
}
