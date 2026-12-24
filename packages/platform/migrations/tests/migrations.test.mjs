import assert from "node:assert/strict";
import { mkdtemp, writeFile, symlink, rm, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import * as migrationApi from "../src/index.mjs";
import { discoverMigrations, executeMigrations } from "../src/migrations.mjs";
import { runMigrations } from "../src/index.mjs";

const migration = (name = "001_initial.sql", sql = "SELECT 1;") => ({ name, sql, checksum: "a".repeat(64) });

test("migration discovery and execution helpers are not public package exports", () => {
  assert.equal("discoverMigrations" in migrationApi, false);
  assert.equal("executeMigrations" in migrationApi, false);
});
test("migration mode is explicit", async () => {
  await assert.rejects(() => runMigrations({ mode: "run", profile: "preview" }), /mode must be plan or apply/);
});
test("discovers migrations in numeric order and computes checksums", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-migration-discovery-"));
  try {
    await writeFile(path.join(root, "1000_next.sql"), "SELECT 1000;");
    await writeFile(path.join(root, "999_previous.sql"), "SELECT 999;");
    const result = await discoverMigrations(root);
    assert.deepEqual(result.map(item => item.name), ["999_previous.sql", "1000_next.sql"]);
    assert.notEqual(result[0].checksum, result[1].checksum);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("rejects symbolic-link migration files and directories", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-migration-symlink-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-migration-outside-"));
  try {
    await writeFile(path.join(outside, "001_external.sql"), "SELECT 1;");
    await symlink(path.join(outside, "001_external.sql"), path.join(root, "001_external.sql"));
    await assert.rejects(() => discoverMigrations(root), /regular file/);
    const linked = path.join(root, "linked");
    await rm(path.join(root, "001_external.sql"));
    await symlink(outside, linked, "dir");
    await assert.rejects(() => discoverMigrations(linked), /real directory/);
  } finally { await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }); }
});
test("rejects invalid names, empty migrations and duplicate numeric sequences", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-migration-invalid-"));
  try {
    await writeFile(path.join(root, "initial.sql"), "SELECT 1;");
    await assert.rejects(() => discoverMigrations(root), /Invalid migration filename/);
    await rm(path.join(root, "initial.sql"));
    await writeFile(path.join(root, "001_first.sql"), "SELECT 1;");
    await writeFile(path.join(root, "0001_duplicate.sql"), "SELECT 2;");
    await assert.rejects(() => discoverMigrations(root), /Duplicate migration sequence/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("plan mode reports pending checksums without applying migrations", async () => {
  const migrations = [migration()];
  let applied = false;
  const provider = { async withLock(_context, operation) { return operation({ async readApplied() { return []; }, async applyMigration() { applied = true; } }); } };
  const result = await executeMigrations({ provider, connectionString: "postgresql://localhost/db", schema: "fixture", migrations, mode: "plan" });
  assert.deepEqual(result.pending.map(item => item.name), ["001_initial.sql"]);
  assert.equal(applied, false);
});
test("rejects an applied later migration when an earlier source migration is pending", async () => {
  const migrations = [migration("001_initial.sql"), migration("002_next.sql")];
  let applied = false;
  const provider = {
    async withLock(_context, operation) {
      return operation({
        async readApplied() { return [{ name: "002_next.sql", checksum: "a".repeat(64) }]; },
        async applyMigration() { applied = true; }
      });
    }
  };
  await assert.rejects(
    () => executeMigrations({ provider, connectionString: "postgresql://localhost/db", schema: "fixture", migrations, mode: "plan" }),
    /out of order: 002_next\.sql/
  );
  await assert.rejects(
    () => executeMigrations({ provider, connectionString: "postgresql://localhost/db", schema: "fixture", migrations, mode: "apply" }),
    /out of order: 002_next\.sql/
  );
  assert.equal(applied, false);
});
test("apply mode delegates each pending migration to the provider session", async () => {
  const migrations = [migration("001_initial.sql"), migration("002_next.sql")], applied = [];
  const provider = { async withLock(_context, operation) { return operation({ async readApplied() { return [{ name: "001_initial.sql", checksum: "a".repeat(64) }]; }, async applyMigration(item) { applied.push(item.name); } }); } };
  const result = await executeMigrations({ provider, connectionString: "postgresql://localhost/db", schema: "fixture", migrations, mode: "apply" });
  assert.deepEqual(applied, ["002_next.sql"]);
  assert.deepEqual(result.applied, ["002_next.sql"]);
});
test("fails closed when applied migration source is missing or checksum changes", async () => {
  const provider = { async withLock(_context, operation) { return operation({ async readApplied() { return [{ name: "001_initial.sql", checksum: "b".repeat(64) }]; }, async applyMigration() {} }); } };
  await assert.rejects(() => executeMigrations({ provider, connectionString: "postgresql://localhost/db", schema: "fixture", migrations: [migration("002_next.sql")], mode: "plan" }), /missing from source/);
  await assert.rejects(() => executeMigrations({ provider, connectionString: "postgresql://localhost/db", schema: "fixture", migrations: [migration("001_initial.sql")], mode: "plan" }), /checksum changed/);
});
