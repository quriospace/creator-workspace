import assert from "node:assert/strict";
import test from "node:test";
import { createMigrationProvider } from "@creator-workspace/provider-supabase-migrations";

function fixtureClient({ relation = null } = {}) {
  const calls = [];
  let ended = false;
  const client = {
    async connect() { calls.push("connect"); },
    async query(sql, values) {
      calls.push({ sql, values });
      if (sql.startsWith("SELECT to_regclass")) return { rows: [{ relation }] };
      if (sql.startsWith("SELECT version, checksum")) return { rows: [] };
      return { rows: [] };
    },
    async end() { ended = true; }
  };
  return { client, calls, ended: () => ended };
}
test("validates PostgreSQL URL and schema before connecting", async () => {
  const { client } = fixtureClient();
  const provider = await createMigrationProvider({ clientFactory: () => client });
  await assert.rejects(() => provider.withLock({ connectionString: "https://example.test", schema: "fixture", mode: "plan" }, async () => {}), /connection string/);
  await assert.rejects(() => provider.withLock({ connectionString: "postgresql://localhost/db", schema: "bad-schema", mode: "plan" }, async () => {}), /schema/);
});
test("status and plan take a lock but do not create schema or ledger tables", async () => {
  for (const mode of ["status", "plan"]) {
    const fixture = fixtureClient(), provider = await createMigrationProvider({ clientFactory: () => fixture.client });
    const result = await provider.withLock({ connectionString: "postgresql://localhost/db", schema: "fixture", mode }, async session => session.readApplied());
    assert.deepEqual(result, []);
    const sql = fixture.calls.filter(item => typeof item === "object").map(item => item.sql);
    assert.ok(sql.some(item => item.includes("pg_advisory_lock")));
    assert.ok(sql.some(item => item.includes("to_regclass")));
    assert.equal(sql.some(item => item.startsWith("CREATE SCHEMA") || item.startsWith("CREATE TABLE")), false);
    assert.equal(fixture.ended(), true);
  }
});
test("apply mode prepares the ledger and applies each migration transactionally", async () => {
  const fixture = fixtureClient(), provider = await createMigrationProvider({ clientFactory: () => fixture.client });
  await provider.withLock({ connectionString: "postgresql://localhost/db", schema: "fixture", mode: "apply" }, async session => {
    assert.deepEqual(await session.readApplied(), []);
    await session.applyMigration({ name: "001_initial.sql", checksum: "a".repeat(64), sql: "CREATE TABLE fixture(id int);" });
  });
  const sql = fixture.calls.filter(item => typeof item === "object").map(item => item.sql);
  assert.ok(sql.some(item => item.startsWith("CREATE SCHEMA IF NOT EXISTS")));
  assert.ok(sql.some(item => item.startsWith("CREATE TABLE IF NOT EXISTS")));
  assert.ok(sql.includes("BEGIN"));
  assert.ok(sql.includes("CREATE TABLE fixture(id int);"));
  assert.ok(sql.some(item => item.startsWith("INSERT INTO")));
  assert.ok(sql.includes("COMMIT"));
  assert.equal(fixture.ended(), true);
});
test("releases advisory lock and closes the connection when operation fails", async () => {
  const fixture = fixtureClient(), provider = await createMigrationProvider({ clientFactory: () => fixture.client });
  await assert.rejects(() => provider.withLock({ connectionString: "postgresql://localhost/db", schema: "fixture", mode: "plan" }, async () => { throw new Error("stop"); }), /stop/);
  const sql = fixture.calls.filter(item => typeof item === "object").map(item => item.sql);
  assert.ok(sql.some(item => item.includes("pg_advisory_unlock")));
  assert.equal(fixture.ended(), true);
});
test("connection failures include actionable pooler guidance without exposing credentials", async () => {
  const provider = await createMigrationProvider({ clientFactory: () => ({ async connect() { const error = new Error("password=do-not-leak"); error.code = "ENETUNREACH"; throw error; }, async end() {} }) });
  await assert.rejects(
    () => provider.withLock({ connectionString: "postgresql://user:secret@db.example.supabase.co:5432/postgres", schema: "fixture", mode: "plan" }, async () => {}),
    error => /Session pooler/.test(error.message) && /ENETUNREACH/.test(error.message) && !error.message.includes("secret") && !error.message.includes("do-not-leak")
  );
});
