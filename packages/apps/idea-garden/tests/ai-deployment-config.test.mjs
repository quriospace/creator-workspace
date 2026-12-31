import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const appRoot = new URL("../", import.meta.url);
const [manifest, preview, production] = await Promise.all([
  readFile(new URL("package.json", appRoot), "utf8").then(JSON.parse),
  readFile(new URL("wrangler.preview.jsonc", appRoot), "utf8").then(JSON.parse),
  readFile(new URL("wrangler.jsonc", appRoot), "utf8").then(JSON.parse)
]);

test("Idea Garden AI enablement is fixed by its deployment profile", () => {
  assert.equal(preview.vars?.AI_ENABLED, "true");
  assert.equal(production.vars?.AI_ENABLED, "false");
  for (const profile of Object.values(manifest.creatorWorkspaceApp.deployment.profiles)) {
    assert.equal(profile.runtimeBindings.variables.includes("AI_ENABLED"), false);
  }
});
