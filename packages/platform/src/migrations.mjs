import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { resolveWithin } from "./utilities.mjs";
import { validateApplicationManifest } from "./manifest.mjs";

export async function runApplicationMigrations({ applicationDirectory, environment, environmentVariables = process.env, providerLoader } = {}) {
  if (!["development", "production"].includes(environment)) throw new Error("Migration environment must be development or production.");
  const root = path.resolve(applicationDirectory);
  const manifestPath = path.join(root, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const contract = validateApplicationManifest(manifest);
  const data = contract.data;
  if (!data || typeof data.provider !== "string" || typeof data.schema !== "string" || typeof data.migrations !== "string") {
    throw new Error("Application must declare creatorWorkspace.data provider, schema, and migrations.");
  }
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(data.schema)) throw new Error("Application data schema must be a lowercase PostgreSQL identifier.");
  const migrationsDirectory = resolveWithin(root, data.migrations);
  const connectionString = environmentVariables["DATA_" + environment.toUpperCase() + "_DATABASE_URL"];
  if (typeof connectionString !== "string" || !connectionString.startsWith("postgres")) {
    throw new Error("DATA_" + environment.toUpperCase() + "_DATABASE_URL is required. No migration was run.");
  }
  const require = createRequire(manifestPath);
  let provider;
  if (providerLoader) provider = await providerLoader(data.provider, require);
  else {
    const providerManifestPath = require.resolve(data.provider + "/package.json");
    const providerManifest = JSON.parse(await readFile(providerManifestPath, "utf8"));
    const metadata = providerManifest.creatorWorkspaceProvider;
    if (providerManifest.name !== data.provider || metadata?.contractVersion !== 1 ||
        typeof metadata.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(metadata.id)) {
      throw new Error("Data provider " + data.provider + " does not implement provider contract v1.");
    }
    const entry = require.resolve(data.provider + "/migrations");
    provider = await import(pathToFileURL(entry).href);
  }
  if (typeof provider?.runMigrations !== "function") throw new Error("Data provider must export runMigrations() from its migrations entry.");
  return provider.runMigrations({ connectionString, schema: data.schema, migrationsDirectory });
}
