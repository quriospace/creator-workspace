import assert from "node:assert/strict";
import test from "node:test";
import manifest from "../package.json" with {type:"json"};
test("Identity Hub declares build, test and both deployment profiles",()=>{
  const app=manifest.creatorWorkspaceApp;
  assert.equal(app.contractVersion,2);
  assert.equal(app.id,"identity-hub");
  assert.equal(app.build.command,"npm");
  assert.deepEqual(Object.keys(app.deployment.profiles).sort(),["preview","production"]);
  assert.ok(app.tests.live.preview);
  assert.ok(app.tests.live.production);
});