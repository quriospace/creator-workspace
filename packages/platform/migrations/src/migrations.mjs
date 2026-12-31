import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { lstat, readdir, readFile } from "node:fs/promises";
import { readApplicationManifest, resolveWithin, validateProviderManifest, validateMigrationProvider, createOperationRequest, createOperationResult } from "@creator-workspace/platform-contracts";
import { publishPlatformEvent } from "@creator-workspace/platform-foundation";

const MIGRATION_PATTERN = /^([0-9]{3,})_[a-z0-9][a-z0-9_-]*\.sql$/;
const DATABASE_MODES = new Set(["status", "plan", "apply"]);
const hash = value => createHash("sha256").update(value).digest("hex");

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
    migrations.push(Object.freeze({ name: item.name, sequence, checksum: hash(sql), sql, format: "sql" }));
  }
  return Object.freeze(migrations);
}

export function validateMigrationSource(migrations) {
  if (!Array.isArray(migrations)) throw new TypeError("Migration source must be an array.");
  const names = new Set(), sequences = new Set();
  for (const item of migrations) {
    if (!item || typeof item.name !== "string" || !MIGRATION_PATTERN.test(item.name) ||
        typeof item.sql !== "string" || !item.sql.trim() || item.format !== undefined && item.format !== "sql" ||
        typeof item.checksum !== "string" || !/^[a-f0-9]{64}$/.test(item.checksum) ||
        hash(item.sql) !== item.checksum) throw new Error("Migration source record is invalid: " + (item?.name || "unknown"));
    const sequence = BigInt(MIGRATION_PATTERN.exec(item.name)[1]).toString();
    if (names.has(item.name) || sequences.has(sequence)) throw new Error("Migration source contains a duplicate name or sequence: " + item.name);
    names.add(item.name);
    sequences.add(sequence);
  }
  for (let index = 1; index < migrations.length; index += 1) {
    if (BigInt(MIGRATION_PATTERN.exec(migrations[index - 1].name)[1]) >= BigInt(MIGRATION_PATTERN.exec(migrations[index].name)[1])) {
      throw new Error("Migration source must be ordered by ascending numeric sequence.");
    }
  }
  return Object.freeze({ valid: true, count: migrations.length, migrations: Object.freeze(migrations.map(({ name, checksum, sequence }) => Object.freeze({ name, checksum, sequence }))) });
}

function selectPending(pending, migrations, { target, steps } = {}) {
  let selected = pending;
  if (target !== undefined) {
    if (typeof target !== "string" || !migrations.some(item => item.name === target)) throw new Error("Migration target does not exist in source: " + String(target));
    const targetIndex = migrations.findIndex(item => item.name === target);
    selected = selected.filter(item => migrations.findIndex(source => source.name === item.name) <= targetIndex);
  }
  if (steps !== undefined && (!Number.isSafeInteger(steps) || steps < 1)) throw new TypeError("Migration steps must be a positive integer.");
  return steps === undefined ? selected : selected.slice(0, steps);
}

export async function executeMigrations({ provider, connectionString, schema, providerConfig = {}, migrations, mode, target, steps, events, operationId, applicationId }) {
  if (!DATABASE_MODES.has(mode)) throw new Error("Database migration mode must be status, plan or apply.");
  if (mode === "status" && (target !== undefined || steps !== undefined)) throw new TypeError("Migration target and steps are supported only by plan and apply.");
  if (typeof connectionString !== "string" || !connectionString.trim()) throw new Error("A database connection string is required by the selected migration provider.");
  if (schema !== undefined && (typeof schema !== "string" || !/^[a-z][a-z0-9_]{0,62}$/.test(schema))) throw new Error("Invalid migration schema.");
  if (!providerConfig || typeof providerConfig !== "object" || Array.isArray(providerConfig)) throw new TypeError("Migration provider configuration must be an object.");
  validateMigrationSource(migrations);
  validateMigrationProvider(provider);
  return provider.withLock({ connectionString, schema, config: providerConfig, mode }, async session => {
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
    if (mode === "status") {
      return Object.freeze({
        mode, schema: schema ?? null, alreadyApplied: applied.size,
        applied: Object.freeze(migrations.filter(item => applied.has(item.name)).map(item => item.name)),
        pending: Object.freeze(pending.map(item => item.name)),
        migrations: Object.freeze(migrations.map(item => Object.freeze({ name: item.name, checksum: item.checksum, status: applied.has(item.name) ? "applied" : "pending" })))
      });
    }
    const selected = selectPending(pending, migrations, { target, steps });
    if (mode === "plan") {
      return Object.freeze({
        mode, schema: schema ?? null, alreadyApplied: applied.size,
        pending: Object.freeze(selected.map(({ name, checksum }) => Object.freeze({ name, checksum }))),
        remaining: Object.freeze(pending.filter(item => !selected.includes(item)).map(item => item.name)),
        applied: Object.freeze([])
      });
    }
    const completed = [];
    for (const item of selected) {
      await publishPlatformEvent(events, { type: "migration.started", source: "platform-migrations", operationId, data: { applicationId, migration: item.name, mode } });
      await session.applyMigration(item);
      completed.push(item.name);
      await publishPlatformEvent(events, { type: "migration.completed", source: "platform-migrations", operationId, data: { applicationId, migration: item.name, mode } });
    }
    const remaining = pending.filter(item => !selected.includes(item));
    return Object.freeze({
      mode, schema: schema ?? null, alreadyApplied: applied.size + completed.length,
      pending: Object.freeze(remaining.map(item => item.name)),
      applied: Object.freeze(completed)
    });
  });
}

async function loadApplicationMigrations(applicationDirectory) {
  const app = await readApplicationManifest(path.resolve(applicationDirectory));
  const declaration = app.contract.migrations;
  if (!declaration) throw new Error("Application does not declare database migrations.");
  const directory = resolveWithin(app.root, declaration.directory, "Migration directory");
  const migrations = await discoverMigrations(directory);
  const validation = validateMigrationSource(migrations);
  return { app, declaration, migrations, validation };
}

async function runMigrationsInternal({ applicationDirectory = process.cwd(), mode, environment = process.env, sourceCommit = null, operationId, events, target, steps } = {}) {
  if (!["validate", ...DATABASE_MODES].includes(mode)) throw new Error("Migration mode must be validate, status, plan or apply.");
  const request = createOperationRequest({
    operation: "migrate:" + mode,
    applicationDirectory: path.resolve(applicationDirectory),
    sourceCommit,
    environment
  });
  const startedAt = new Date().toISOString();
  const { app, declaration, migrations, validation } = await loadApplicationMigrations(request.applicationDirectory);
  const operation = "migrate:" + mode;
  await publishPlatformEvent(events, { type: "operation.started", source: "platform-migrations", operationId, data: { operation, applicationId: app.application.id } });
  let data = validation;
  if (mode !== "validate") {
    const connectionEnv = declaration.connectionEnv || "DATA_DATABASE_URL";
    const connectionString = environment[connectionEnv];
    if (typeof connectionString !== "string" || !connectionString.trim()) throw new Error(connectionEnv + " is required by the selected migration provider.");
    const require = createRequire(app.manifestPath), name = declaration.provider;
    const manifestPath = require.resolve(name + "/package.json"), manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    validateProviderManifest(manifest, name);
    const module = await import(pathToFileURL(require.resolve(name)).href);
    if (typeof module.createMigrationProvider !== "function") throw new Error("Migration provider must export createMigrationProvider().");
    const provider = validateMigrationProvider(await module.createMigrationProvider(declaration.config || {}));
    data = await executeMigrations({
      provider, connectionString, schema: declaration.schema, providerConfig: declaration.config || {},
      migrations, mode, target, steps, events, operationId, applicationId: app.application.id
    });
  }
  const operationResult = createOperationResult({ operationId, operation, application: app.application, sourceCommit, status: "success", startedAt, data });
  await publishPlatformEvent(events, { type: "operation.completed", source: "platform-migrations", operationId, data: { operation, applicationId: app.application.id, status: "success" } });
  return operationResult;
}

/** Source validation does not connect to a database or load a migration provider. */
export async function validateMigrations(options = {}) {
  return runMigrations({ ...options, mode: "validate" });
}
export async function getMigrationStatus(options = {}) {
  return runMigrations({ ...options, mode: "status" });
}
export async function planMigrations(options = {}) {
  return runMigrations({ ...options, mode: "plan" });
}
export async function applyMigrations(options = {}) {
  return runMigrations({ ...options, mode: "apply" });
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
        data: { operation: "migrate:" + (options.mode || "unknown"), message: error?.message || String(error) }
      });
    } catch {}
    throw error;
  }
}
