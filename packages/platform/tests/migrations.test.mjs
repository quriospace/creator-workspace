import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runApplicationMigrations } from "../src/migrations.mjs";

async function fixture(data = { provider: "@creator-workspace/provider-supabase-data", schema: "fixture_app", migrations: "./database/migrations" }) {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-migrations-"));
  await mkdir(path.join(root, "database", "migrations"), { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "fixture-app",
    version: "1.0.0",
    creatorWorkspace: {
      contractVersion: 1,
      id: "fixture-app",
      lifecycle: "./lifecycle.mjs",
      artifact: { directory: "dist", entry: "index.html" },
      deployment: { provider: "@creator-workspace/provider-cloudflare-deployment", config: {} },
      capabilities: {},
      data
    }
  }));
  return root;
}
test("requires an explicit target environment", async () => {
  const root = await fixture();
  try { await assert.rejects(() => runApplicationMigrations({ applicationDirectory: root, environment: "preview" }), /environment/); }
  finally { await rm(root, { recursive: true, force: true }); }
});
test("requires the environment-specific database connection before loading a provider", async () => {
  const root = await fixture();
  try {
    await assert.rejects(() => runApplicationMigrations({ applicationDirectory: root, environment: "development", environmentVariables: {}, providerLoader: async () => { throw new Error("must not load"); } }), /DATA_DEVELOPMENT_DATABASE_URL/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("rejects invalid schema names before invoking the provider", async () => {
  const root = await fixture({ provider: "provider", schema: "bad-name", migrations: "./database/migrations" });
  try {
    await assert.rejects(() => runApplicationMigrations({ applicationDirectory: root, environment: "development", environmentVariables: { DATA_DEVELOPMENT_DATABASE_URL: "postgresql://localhost/db" }, providerLoader: async () => ({ runMigrations: async () => { throw new Error("must not run"); } }) }), /schema/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("invokes only the explicitly selected provider with the app-owned migration directory", async () => {
  const root = await fixture();
  try {
    let received;
    const result = await runApplicationMigrations({
      applicationDirectory: root,
      environment: "development",
      environmentVariables: { DATA_DEVELOPMENT_DATABASE_URL: "postgresql://localhost/db" },
      providerLoader: async (name) => {
        assert.equal(name, "@creator-workspace/provider-supabase-data");
        return { runMigrations: async input => { received = input; return { schema: input.schema, applied: [], alreadyApplied: 0 }; } };
      }
    });
    assert.equal(result.schema, "fixture_app");
    assert.equal(received.schema, "fixture_app");
    assert.equal(received.connectionString, "postgresql://localhost/db");
    assert.equal(received.migrationsDirectory, path.join(root, "database", "migrations"));
  } finally { await rm(root, { recursive: true, force: true }); }
});
