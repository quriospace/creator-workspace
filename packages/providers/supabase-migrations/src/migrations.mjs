import { Client } from "pg";

function assertSchema(schema) {
  if (typeof schema !== "string" || !/^[a-z][a-z0-9_]{0,62}$/.test(schema)) throw new TypeError("Invalid migration schema.");
}
function quoteSchema(schema) {
  assertSchema(schema);
  return '"' + schema + '"';
}
export async function createMigrationProvider({ clientFactory = options => new Client(options) } = {}) {
  return Object.freeze({
    async withLock({ connectionString, schema, mode }, operation) {
      if (typeof connectionString !== "string" || !(connectionString.startsWith("postgres://") || connectionString.startsWith("postgresql://"))) throw new TypeError("A PostgreSQL connection string is required.");
      assertSchema(schema);
      if (!["plan", "apply"].includes(mode) || typeof operation !== "function") throw new TypeError("A valid migration mode and operation callback are required.");
      const quotedSchema = quoteSchema(schema), ledger = quotedSchema + '."cw_schema_migrations"';
      const client = clientFactory({ connectionString, connectionTimeoutMillis: 10000, query_timeout: 60000, statement_timeout: 60000, application_name: "creator-workspace-migrate" });
      try { await client.connect(); }
      catch (error) {
        const code = typeof error?.code === "string" ? error.code : "connection-error";
        try { await client.end(); } catch {}
        throw new Error("Unable to reach the configured PostgreSQL endpoint (" + code + "). Verify that DATA_DATABASE_URL is reachable from this runner. For Supabase projects where the direct database host is not reachable (including IPv4-only runners), use the Session pooler connection string from the project Connect panel. Confirm the selected environment has outbound PostgreSQL access and that the endpoint, port and credentials are current.");
      }
      const lockKey = "creator-workspace-migrations:" + schema;
      let locked = false;
      try {
        await client.query("SELECT pg_advisory_lock(hashtext($1))", [lockKey]);
        locked = true;
        if (mode === "apply") {
          await client.query("CREATE SCHEMA IF NOT EXISTS " + quotedSchema);
          await client.query("CREATE TABLE IF NOT EXISTS " + ledger + " (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())");
        }
        let ledgerExists = mode === "apply";
        if (!ledgerExists) {
          const result = await client.query("SELECT to_regclass($1) AS relation", [schema + ".cw_schema_migrations"]);
          ledgerExists = Boolean(result.rows[0]?.relation);
        }
        const session = Object.freeze({
          async readApplied() {
            if (!ledgerExists) return [];
            const result = await client.query("SELECT version, checksum FROM " + ledger + " ORDER BY version");
            return result.rows.map(row => ({ name: row.version, checksum: row.checksum }));
          },
          async applyMigration(migration) {
            if (!ledgerExists || typeof migration?.name !== "string" || typeof migration.checksum !== "string" || !/^[a-f0-9]{64}$/.test(migration.checksum) || typeof migration.sql !== "string") throw new Error("Invalid migration record for PostgreSQL adapter.");
            await client.query("BEGIN");
            try {
              await client.query(migration.sql);
              await client.query("INSERT INTO " + ledger + " (version, checksum) VALUES ($1, $2)", [migration.name, migration.checksum]);
              await client.query("COMMIT");
            } catch (error) {
              try { await client.query("ROLLBACK"); } catch {}
              throw new Error("PostgreSQL migration transaction failed (" + migration.name + ", " + (error?.code || "database-error") + ").");
            }
          }
        });
        return await operation(session);
      } finally {
        if (locked) try { await client.query("SELECT pg_advisory_unlock(hashtext($1))", [lockKey]); } catch {}
        await client.end();
      }
    }
  });
}
