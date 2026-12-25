import assert from "node:assert/strict";
import test from "node:test";
import manifest from "../package.json" with {type:"json"};
test("Idea Garden declares build, tests, deployment and explicit migrations",()=>{
  const app=manifest.creatorWorkspaceApp;
  assert.equal(app.contractVersion,2);
  assert.equal(app.id,"idea-garden");
  assert.deepEqual(Object.keys(app.deployment.profiles).sort(),["preview","production"]);
  assert.equal(app.migrations.provider,"@creator-workspace/provider-supabase-migrations");
  assert.equal(app.migrations.schema,"idea_garden");
  assert.ok(app.tests.live.preview);
  assert.ok(app.tests.live.production);
});