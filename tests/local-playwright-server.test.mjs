import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const config = JSON.parse(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8"));
const playwright = readFileSync(new URL("../playwright.config.ts", import.meta.url), "utf8");
const build = readFileSync(new URL("../scripts/build-test-site.sh", import.meta.url), "utf8");
test("local Playwright server builds and serves the canonical _output/site tree", () => {
  assert.equal(config.main, "./_output/site/_worker.js");
  assert.equal(config.assets.directory, "./_output/site");
  assert.deepEqual(config.previews, {});
  assert.equal(config.durable_objects, undefined);
  assert.ok(playwright.includes("npm run build:test-site -- idea-garden && npx wrangler dev --local --config wrangler.jsonc --port 4173"));
  assert.ok(build.includes('bash scripts/build-preview.sh "$project_id"'));
});
