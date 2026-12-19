import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runMigrations } from "../src/migrations.mjs";

test("validates the PostgreSQL URL and schema before connecting", async () => {
  await assert.rejects(() => runMigrations({ connectionString: "https://example.test", schema: "app", migrationsDirectory: "/tmp" }), /connection string/);
  await assert.rejects(() => runMigrations({ connectionString: "postgresql://localhost/db", schema: "bad-schema", migrationsDirectory: "/tmp" }), /schema/);
});
test("rejects SQL files without a numbered migration name before connecting", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-migrations-"));
  try {
    await writeFile(path.join(root, "initial.sql"), "SELECT 1;");
    await assert.rejects(() => runMigrations({ connectionString: "postgresql://localhost/db", schema: "fixture", migrationsDirectory: root }), /Invalid migration filename/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("requires at least one SQL migration", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-migrations-empty-"));
  try {
    await assert.rejects(() => runMigrations({ connectionString: "postgresql://localhost/db", schema: "fixture", migrationsDirectory: root }), /No SQL migrations/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
