import assert from "node:assert/strict";
import test from "node:test";
import { validateApplicationManifest } from "../src/manifest.mjs";

const base = {
  name: "@creator-workspace/example",
  version: "1.0.0",
  creatorWorkspace: {
    contractVersion: 1,
    id: "example",
    lifecycle: "./platform/lifecycle.mjs",
    artifact: { directory: "dist", entry: "index.html" },
    deployment: { provider: "@creator-workspace/provider-cloudflare-deployment", config: {} },
    capabilities: {}
  }
};
test("accepts an explicit app-owned schema and migrations directory", () => {
  const manifest = structuredClone(base);
  manifest.creatorWorkspace.data = {
    provider: "@creator-workspace/provider-supabase-data",
    schema: "example_app",
    migrations: "./database/migrations"
  };
  assert.equal(validateApplicationManifest(manifest).data.schema, "example_app");
});
test("rejects unsafe schema identifiers and non-relative migration paths", () => {
  for (const data of [
    { provider: "@creator-workspace/provider-supabase-data", schema: "bad-name", migrations: "./database/migrations" },
    { provider: "@creator-workspace/provider-supabase-data", schema: "example_app", migrations: "/tmp/migrations" },
    { provider: "../provider", schema: "example_app", migrations: "./database/migrations" }
  ]) {
    const manifest = structuredClone(base);
    manifest.creatorWorkspace.data = data;
    assert.throws(() => validateApplicationManifest(manifest), /creatorWorkspace\.data/);
  }
});
