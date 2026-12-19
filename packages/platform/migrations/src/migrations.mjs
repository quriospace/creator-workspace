import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { lstat, readdir, readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { readApplicationManifest, resolveProfile, resolveWithin, validateProviderManifest, validateMigrationProvider, createOperationRequest, createOperationResult } from "@creator-workspace/platform-contracts";

const MIGRATION_PATTERN = /^([0-9]{3,})_[a-z0-9][a-z0-9_-]*\.sql$/;

function installProviderDependencies(providerRoot, runner = spawnSync) {
  const env = {};
  for (const key of ["PATH", "HOME", "SystemRoot", "WINDIR", "TEMP", "TMP", "TMPDIR"]) if (process.env[key] !== undefined) env[key] = process.env[key];
  const result = runner("npm", ["install", "--prefix", providerRoot, "--no-audit", "--no-fund", "--no-package-lock"], { cwd: providerRoot, env, encoding: "utf8", stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Migration provider dependency installation failed with exit code " + result.status + ".");
}

export async function discoverMigrations(migrationsDirectory) {
  const directoryStat = await lstat(migrationsDirectory);
  if (directoryStat.isSymbolicLink() || !directoryStat.isDirectory()) throw new Error("Migration directory must be a real directory.");
  const names = (await readdir(migrationsDirectory)).filter(name => name.endsWith(".sql"));
  if (!names.length) throw new Error("No SQL migrations were found.");
  const ordered = names.map(name => {
    const match = MIGRATION_PATTERN.exec(name);
    if (!match) throw new Error("Invalid migration filename: " + name);
    return { name, sequence: BigInt(match[1]) };
  }).sort((a, b) => a.sequence < b.sequence ? -1 : a.sequence > b.sequence ? 1 : 0);
  const seen = new Set(), migrations = [];
  for (const item of ordered) {
    const sequence = item.sequence.toString();
    if (seen.has(sequence)) throw new Error("Duplicate migration sequence: " + sequence);
    seen.add(sequence);
    const file = path.join(migrationsDirectory, item.name), fileStat = await lstat(file);
    if (fileStat.isSymbolicLink() || !fileStat.isFile()) throw new Error("Migration must be a regular file: " + item.name);
    const sql = await readFile(file, "utf8");
    if (!sql.trim()) throw new Error("Migration is empty: " + item.name);
    migrations.push(Object.freeze({ name: item.name, checksum: createHash("sha256").update(sql).digest("hex"), sql }));
  }
  return Object.freeze(migrations);
}

export async function executeMigrations({ provider, connectionString, schema, migrations, mode }) {
  if (!["plan", "apply"].includes(mode)) throw new Error("Migration mode must be plan or apply.");
  if (typeof connectionString !== "string" || !(connectionString.startsWith("postgres://") || connectionString.startsWith("postgresql://"))) throw new Error("A PostgreSQL connection string is required. Set DATA_DATABASE_URL to a reachable endpoint; for Supabase, use the Session pooler connection string when direct connectivity is unavailable.");
  if (typeof schema !== "string" || !/^[a-z][a-z0-9_]{0,62}$/.test(schema)) throw new Error("Invalid migration schema.");
  if (!Array.isArray(migrations) || migrations.some(item => !item || typeof item.name !== "string" || typeof item.sql !== "string" || !item.sql.trim() || typeof item.checksum !== "string" || !/^[a-f0-9]{64}$/.test(item.checksum))) throw new Error("Migration source records are invalid.");
  if (new Set(migrations.map(item => item.name)).size !== migrations.length) throw new Error("Migration source contains duplicate names.");
  validateMigrationProvider(provider);
  return provider.withLock({ connectionString, schema, mode }, async session => {
    if (!session || typeof session.readApplied !== "function" || typeof session.applyMigration !== "function") throw new Error("Migration provider session does not implement the v2 migration session contract.");
    const appliedRows = await session.readApplied();
    if (!Array.isArray(appliedRows)) throw new Error("Migration provider returned an invalid migration ledger.");
    const applied = new Map();
    for (const row of appliedRows) {
      if (!row || typeof row.name !== "string" || typeof row.checksum !== "string" || !/^[a-f0-9]{64}$/.test(row.checksum) || applied.has(row.name)) throw new Error("Migration provider returned an invalid or duplicate ledger entry.");
      applied.set(row.name, row.checksum);
    }
    const sourceNames = new Set(migrations.map(item => item.name));
    for (const name of applied.keys()) if (!sourceNames.has(name)) throw new Error("Applied migration is missing from source: " + name);
    const pending = [];
    for (const item of migrations) {
      const checksum = applied.get(item.name);
      if (checksum !== undefined && checksum !== item.checksum) throw new Error("Applied migration checksum changed: " + item.name);
      if (checksum === undefined) pending.push(item);
    }
    if (mode === "plan") return Object.freeze({ schema, pending: Object.freeze(pending.map(({ name, checksum }) => Object.freeze({ name, checksum }))), alreadyApplied: applied.size, applied: Object.freeze([]), mode });
    const completed = [];
    for (const item of pending) {
      await session.applyMigration(item);
      completed.push(item.name);
    }
    return Object.freeze({ schema, pending: Object.freeze([]), alreadyApplied: applied.size, applied: Object.freeze(completed), mode });
  });
}

export async function runMigrations({ applicationDirectory = process.cwd(), profile, mode, environment = process.env, installDependencies = installProviderDependencies, operationId } = {}) {
  if (!["plan", "apply"].includes(mode)) throw new Error("Migration mode must be plan or apply.");
  const request = createOperationRequest({ operation: mode === "plan" ? "migrate:plan" : "migrate:apply", applicationDirectory: path.resolve(applicationDirectory), profile, mode, sourceCommit: environment.SOURCE_COMMIT || null, environment });
  const startedAt = new Date().toISOString(), app = await readApplicationManifest(request.applicationDirectory), selected = resolveProfile(app.contract, profile), migration = app.contract.migrations;
  if (!migration) throw new Error("Application does not declare database migrations.");
  const connectionString = environment.DATA_DATABASE_URL;
  if (typeof connectionString !== "string" || !(connectionString.startsWith("postgres://") || connectionString.startsWith("postgresql://"))) throw new Error("DATA_DATABASE_URL is required for the selected protected profile. Configure a reachable PostgreSQL endpoint; for Supabase, use the Session pooler connection string when direct connectivity is unavailable.");
  const directory = resolveWithin(app.root, migration.directory, "Migration directory");
  const migrations = await discoverMigrations(directory);
  const require = createRequire(app.manifestPath), name = migration.provider;
  const manifestPath = require.resolve(name + "/package.json"), manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  validateProviderManifest(manifest, name);
  const providerRoot = path.dirname(manifestPath), dependencies = { ...manifest.dependencies, ...manifest.optionalDependencies, ...manifest.devDependencies };
  if (Object.keys(dependencies).length) installDependencies(providerRoot);
  const module = await import(pathToFileURL(require.resolve(name)).href);
  if (typeof module.createMigrationProvider !== "function") throw new Error("Migration provider must export createMigrationProvider().");
  const provider = validateMigrationProvider(await module.createMigrationProvider());
  const data = await executeMigrations({ provider, connectionString, schema: migration.schema, migrations, mode });
  return createOperationResult({ operationId, operation: mode === "plan" ? "migrate:plan" : "migrate:apply", application: app.application, profile: selected.name, sourceCommit: environment.SOURCE_COMMIT || null, status: "success", startedAt, data });
}
