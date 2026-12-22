import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import {
  discoverValidationPackages,
  getValidationChecks,
  matchesValidationPattern,
  selectAffectedValidationPackages
} from "@creator-workspace/platform-registry";

const root = path.resolve(import.meta.dirname, "..");
const items = await discoverValidationPackages({ workspaceRoot: root });

test("packages declare mandatory test scripts", () => {
  assert.ok(items.length >= 20);
  for (const record of items) assert.ok(record.validation.groups.must.length, record.relative);
});

test("glob patterns support nested paths", () => {
  assert.equal(matchesValidationPattern("docs/a.md", "docs/**"), true);
  assert.equal(matchesValidationPattern("docs/n/a.md", "docs/*.md"), false);
  assert.equal(matchesValidationPattern("docs/n/a.md", "docs/**/*.md"), true);
});

test("shared package changes select transitive dependents through package-name dependencies", () => {
  const selected = new Set(selectAffectedValidationPackages(items, ["packages/platform/contracts/src/application.mjs"]).map(x => x.relative));
  for (const relative of ["packages/platform/contracts", "packages/platform/build", "packages/platform/cli", "packages/apps/idea-garden", "packages/apps/identity-hub"]) {
    assert.ok(selected.has(relative), relative);
  }
});

test("package owners can watch additional repository paths", () => {
  const record = { relative: "packages/example", dir: root, manifest: { name: "@example/test" }, validation: { watch: ["docs/example/**"], groups: { must: ["test"] }, all: ["test"] } };
  assert.deepEqual(selectAffectedValidationPackages([record], ["docs/example/a.md"]), [record]);
});

test("unknown paths select every package and full validation is deterministic", () => {
  assert.equal(selectAffectedValidationPackages(items, ["unclassified.txt"]).length, items.length);
  assert.equal(selectAffectedValidationPackages(items, [], { runAll: true }).length, items.length);
});

test("all validation checks are derived and deduplicated across arbitrary named groups", () => {
  const record = { validation: { groups: { must: ["test", "build"], browser: ["test:browser"], audit: ["audit", "test"] }, all: ["test", "build", "test:browser", "audit"] } };
  assert.deepEqual(getValidationChecks(record, "all"), ["test", "build", "test:browser", "audit"]);
  assert.deepEqual(getValidationChecks(record, "audit"), ["audit", "test"]);
  assert.throws(() => getValidationChecks(record, "missing"), /Unknown validation group/);
});
