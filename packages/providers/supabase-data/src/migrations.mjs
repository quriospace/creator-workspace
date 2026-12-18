import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";

const MIGRATION_PATTERN = /^([0-9]{3,})_[a-z0-9][a-z0-9_-]*\.sql$/;
const LOCK_ID = "creator-workspace-migrations";

export async function runMigrations({ connectionString, schema, migrationsDirectory } = {}) {
  if (typeof connectionString !== "string" || !connectionString.startsWith("postgres")) throw new TypeError("A PostgreSQL connection string is required.");
  if (typeof schema !== "string" || !/^[a-z][a-z0-9_]{0,62}$/.test(schema)) throw new TypeError("Invalid migration schema.");
  if (typeof migrationsDirectory !== "string" || !path.isAbsolute(migrationsDirectory)) throw new TypeError("An absolute migrations directory is required.");
  const names = (await readdir(migrationsDirectory)).filter(name => name.endsWith(".sql")).sort();
  if (!names.length) throw new Error("No SQL migrations were found.");
  const seen = new Set();
  const migrations = [];
  for (const name of names) {
    const match = MIGRATION_PATTERN.exec(name);
    if (!match) throw new Error("Invalid migration filename: " + name);
    if (seen.has(match[1])) throw new Error("Duplicate migration sequence: " + match[1]);
    seen.add(match[1]);
    const sql = await readFile(path.join(migrationsDirectory, name), "utf8");
    if (!sql.trim()) throw new Error("Migration is empty: " + name);
    migrations.push({ name, checksum: createHash("sha256").update(sql).digest("hex"), sql });
  }

  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000, query_timeout: 60_000, statement_timeout: 60_000, application_name: "creator-workspace-migrate" });
  await client.connect();
  const applied = [];
  try {
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [LOCK_ID + ":" + schema]);
    await client.query("CREATE SCHEMA IF NOT EXISTS " + '"' + schema + '"');
    await client.query("CREATE TABLE IF NOT EXISTS " + '"' + schema + '"."cw_schema_migrations" (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    const existing = await client.query("SELECT version, checksum FROM " + '"' + schema + '"."cw_schema_migrations" ORDER BY version');
    const checksums = new Map(existing.rows.map(row => [row.version, row.checksum]));
    const sourceNames = new Set(migrations.map(migration => migration.name));
    for (const version of checksums.keys()) {
      if (!sourceNames.has(version)) throw new Error("Applied migration is missing from source: " + version);
    }
    for (const migration of migrations) {
      const previous = checksums.get(migration.name);
      if (previous) {
        if (previous !== migration.checksum) throw new Error("Applied migration checksum changed: " + migration.name);
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(migration.sql);
        await client.query("INSERT INTO " + '"' + schema + '"."cw_schema_migrations" (version, checksum) VALUES ($1, $2)', [migration.name, migration.checksum]);
        await client.query("COMMIT");
        applied.push(migration.name);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error("Migration failed (" + migration.name + "): " + (error.code || "database-error"));
      }
    }
    return Object.freeze({ schema, applied: Object.freeze(applied), alreadyApplied: migrations.length - applied.length });
  } finally {
    try { await client.query("SELECT pg_advisory_unlock(hashtext($1))", [LOCK_ID + ":" + schema]); } catch {}
    await client.end();
  }
}
