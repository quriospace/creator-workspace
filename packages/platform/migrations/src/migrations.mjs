import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { lstat, readdir, readFile } from "node:fs/promises";
import { readApplicationManifest, resolveProfile, resolveWithin, validateProviderManifest, validateMigrationProvider, createOperationRequest, createOperationResult } from "@creator-workspace/platform-contracts";
import { publishPlatformEvent } from "@creator-workspace/platform-foundation";

const MIGRATION_PATTERN = /^([0-9]{3,})_[a-z0-9][a-z0-9_-]*\.sql$/;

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

export async function executeMigrations({ provider, connectionString, schema, migrations, mode, events, operationId, applicationId }) {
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
    let earlierMigrationPending = false;
    for (const item of migrations) {
      const checksum = applied.get(item.name);
      if (checksum !== undefined && checksum !== item.checksum) throw new Error("Applied migration checksum changed: " + item.name);
      if (checksum === undefined) {
        earlierMigrationPending = true;
        pending.push(item);
      } else if (earlierMigrationPending) {
        throw new Error("Applied migration is out of order: " + item.name + " has an earlier source migration that is still pending.");
      }
    }
    if (mode === "plan") return Object.freeze({ schema, pending: Object.freeze(pending.map(({ name, checksum }) => Object.freeze({ name, checksum }))), alreadyApplied: applied.size, applied: Object.freeze([]), mode });
    const completed = [];
    for (const item of pending) {
      await publishPlatformEvent(events, { type: "migration.started", source: "platform-migrations", operationId, data: { applicationId, migration: item.name, mode } });
      await session.applyMigration(item);
      completed.push(item.name);
      await publishPlatformEvent(events, { type: "migration.completed", source: "platform-migrations", operationId, data: { applicationId, migration: item.name, mode } });
    }
    return Object.freeze({ schema, pending: Object.freeze([]), alreadyApplied: applied.size, applied: Object.freeze(completed), mode });
  });
}

async function runMigrationsInternal({ applicationDirectory = process.cwd(), profile, mode, environment = process.env, operationId, events } = {}) {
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
  const module = await import(pathToFileURL(require.resolve(name)).href);
  if (typeof module.createMigrationProvider !== "function") throw new Error("Migration provider must export createMigrationProvider().");
  const provider = validateMigrationProvider(await module.createMigrationProvider());
  const operation = mode === "plan" ? "migrate:plan" : "migrate:apply";
  await publishPlatformEvent(events, { type: "operation.started", source: "platform-migrations", operationId, data: { operation, applicationId: app.application.id, profile: selected.name } });
  const data = await executeMigrations({ provider, connectionString, schema: migration.schema, migrations, mode, events, operationId, applicationId: app.application.id });
  const operationResult = createOperationResult({ operationId, operation, application: app.application, profile: selected.name, sourceCommit: environment.SOURCE_COMMIT || null, status: "success", startedAt, data });
  await publishPlatformEvent(events, { type: "operation.completed", source: "platform-migrations", operationId, data: { operation, applicationId: app.application.id, profile: selected.name, status: "success" } });
  return operationResult;
}

/** A failed observer must never replace the original migration exception. */
export async function runMigrations(options = {}) {
  try {
    return await runMigrationsInternal(options);
  } catch (error) {
    try {
      await publishPlatformEvent(options.events, {
        type: "operation.failed",
        source: "platform-migrations",
        operationId: options.operationId,
        data: {
          operation: options.mode === "plan" ? "migrate:plan" : "migrate:apply",
          message: error?.message || String(error)
        }
      });
    } catch {}
    throw error;
  }
}
