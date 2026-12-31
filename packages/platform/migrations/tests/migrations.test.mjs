import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, symlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import * as migrationApi from "../src/index.mjs";
import { fileURLToPath } from "node:url";

const checksum = sql => createHash("sha256").update(sql).digest("hex");
const migration = (name = "001_initial.sql", sql = "SELECT 1;") => ({ name, sql, checksum: checksum(sql), format: "sql" });

test("public migration API exposes discovery, validation, status, plan, apply and execution", () => {
  for (const name of ["discoverMigrations", "validateMigrationSource", "validateMigrations", "getMigrationStatus", "planMigrations", "applyMigrations", "runMigrations", "executeMigrations"]) {
    assert.equal(typeof migrationApi[name], "function", name);
  }
});
test("migration mode is explicit and profile-independent", async () => {
  await assert.rejects(() => migrationApi.runMigrations({ mode: "run" }), /mode must be validate, status, plan or apply/);
});
test("discovers migrations in numeric order and computes stable checksums", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-migration-discovery-"));
  try {
    await writeFile(path.join(root, "1000_next.sql"), "SELECT 1000;");
    await writeFile(path.join(root, "999_previous.sql"), "SELECT 999;");
    const result = await migrationApi.discoverMigrations(root);
    assert.deepEqual(result.map(item => item.name), ["999_previous.sql", "1000_next.sql"]);
    assert.equal(result[0].checksum, checksum(result[0].sql));
    assert.notEqual(result[0].checksum, result[1].checksum);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("rejects symbolic-link migration files and directories", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-migration-symlink-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-migration-outside-"));
  try {
    await writeFile(path.join(outside, "001_external.sql"), "SELECT 1;");
    await symlink(path.join(outside, "001_external.sql"), path.join(root, "001_external.sql"));
    await assert.rejects(() => migrationApi.discoverMigrations(root), /regular file/);
    const linked = path.join(root, "linked");
    await rm(path.join(root, "001_external.sql"));
    await symlink(outside, linked, "dir");
    await assert.rejects(() => migrationApi.discoverMigrations(linked), /real directory/);
  } finally { await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }); }
});
test("rejects invalid names, empty migrations and duplicate numeric sequences", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-migration-invalid-"));
  try {
    await writeFile(path.join(root, "initial.sql"), "SELECT 1;");
    await assert.rejects(() => migrationApi.discoverMigrations(root), /Invalid migration filename/);
    await rm(path.join(root, "initial.sql"));
    await writeFile(path.join(root, "001_first.sql"), "SELECT 1;");
    await writeFile(path.join(root, "0001_duplicate.sql"), "SELECT 2;");
    await assert.rejects(() => migrationApi.discoverMigrations(root), /Duplicate migration sequence/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("source validation checks checksums, names, sequences and ordering", () => {
  const source = [migration(), migration("002_next.sql", "SELECT 2;")];
  assert.equal(migrationApi.validateMigrationSource(source).count, 2);
  assert.throws(() => migrationApi.validateMigrationSource([{ ...source[0], checksum: "a".repeat(64) }]), /invalid/);
  assert.throws(() => migrationApi.validateMigrationSource([source[1], source[0]]), /ascending numeric sequence/);
  assert.throws(() => migrationApi.validateMigrationSource([source[0], { ...source[1], name: "0001_duplicate.sql" }]), /duplicate name or sequence/);
});
test("status reports applied and pending migrations without applying", async () => {
  const migrations = [migration(), migration("002_next.sql", "SELECT 2;")];
  let applied = false, context;
  const provider = { async withLock(value, operation) { context = value; return operation({ async readApplied() { return [{ name: "001_initial.sql", checksum: migrations[0].checksum }]; }, async applyMigration() { applied = true; } }); } };
  const result = await migrationApi.executeMigrations({ provider, connectionString: "opaque://provider-owned", migrations, mode: "status" });
  assert.equal(context.mode, "status");
  assert.deepEqual(result.applied, ["001_initial.sql"]);
  assert.deepEqual(result.pending, ["002_next.sql"]);
  assert.equal(result.migrations[1].status, "pending");
  assert.equal(applied, false);
});
test("plan supports target and step limits without applying", async () => {
  const migrations = [migration(), migration("002_next.sql", "SELECT 2;"), migration("003_last.sql", "SELECT 3;")];
  let applied = false;
  const provider = { async withLock(_context, operation) { return operation({ async readApplied() { return []; }, async applyMigration() { applied = true; } }); } };
  const result = await migrationApi.executeMigrations({ provider, connectionString: "provider://db", migrations, mode: "plan", target: "003_last.sql", steps: 2 });
  assert.deepEqual(result.pending.map(item => item.name), ["001_initial.sql", "002_next.sql"]);
  assert.deepEqual(result.remaining, ["003_last.sql"]);
  assert.equal(applied, false);
  await assert.rejects(() => migrationApi.executeMigrations({ provider, connectionString: "provider://db", migrations, mode: "plan", target: "missing.sql" }), /target does not exist/);
});
test("rejects an applied later migration when an earlier source migration is pending", async () => {
  const migrations = [migration(), migration("002_next.sql", "SELECT 2;")];
  let applied = false;
  const provider = { async withLock(_context, operation) { return operation({
    async readApplied() { return [{ name: "002_next.sql", checksum: migrations[1].checksum }]; },
    async applyMigration() { applied = true; }
  }); } };
  await assert.rejects(() => migrationApi.executeMigrations({ provider, connectionString: "provider://db", migrations, mode: "plan" }), /out of order: 002_next\.sql/);
  assert.equal(applied, false);
});
test("apply delegates only selected pending migrations to the provider", async () => {
  const migrations = [migration(), migration("002_next.sql", "SELECT 2;"), migration("003_last.sql", "SELECT 3;")], applied = [];
  const provider = { async withLock(_context, operation) { return operation({
    async readApplied() { return [{ name: "001_initial.sql", checksum: migrations[0].checksum }]; },
    async applyMigration(item) { applied.push(item.name); }
  }); } };
  const result = await migrationApi.executeMigrations({ provider, connectionString: "provider://db", migrations, mode: "apply", steps: 1 });
  assert.deepEqual(applied, ["002_next.sql"]);
  assert.deepEqual(result.applied, ["002_next.sql"]);
  assert.deepEqual(result.pending, ["003_last.sql"]);
});
test("fails closed when applied source is missing or checksum changes", async () => {
  const provider = { async withLock(_context, operation) { return operation({ async readApplied() { return [{ name: "001_initial.sql", checksum: "b".repeat(64) }]; }, async applyMigration() {} }); } };
  await assert.rejects(() => migrationApi.executeMigrations({ provider, connectionString: "provider://db", migrations: [migration("002_next.sql")], mode: "plan" }), /missing from source/);
  await assert.rejects(() => migrationApi.executeMigrations({ provider, connectionString: "provider://db", migrations: [migration()], mode: "plan" }), /checksum changed/);
});
test("source validation runs without a database connection or provider loading", async () => {
  const appDirectory = fileURLToPath(new URL("../../../apps/idea-garden", import.meta.url));
  const result = await migrationApi.validateMigrations({ applicationDirectory: appDirectory });
  assert.equal(result.operation, "migrate:validate");
  assert.equal(result.profile, null);
  assert.equal(result.status, "success");
  assert.ok(result.data.count >= 1);
});
