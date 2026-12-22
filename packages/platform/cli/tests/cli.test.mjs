import assert from "node:assert/strict";
import test from "node:test";
import { parseArguments } from "../src/cli.mjs";

test("parses standalone operation commands", () => {
  assert.deepEqual(parseArguments(["deploy", "--profile", "preview", "--artifact", "dist"]), {
    command: "deploy", mode: undefined, options: { profile: "preview", artifact: "dist" }
  });
  assert.equal(parseArguments(["migrate", "plan", "--profile", "preview"]).mode, "plan");
});

test("parses application registry commands and workspace selectors", () => {
  assert.equal(parseArguments(["apps", "list", "--json"]).mode, "list");
  assert.deepEqual(parseArguments(["apps", "resolve", "--app", "idea-garden", "--require-migrations"]), {
    command: "apps", mode: "resolve", options: { app: "idea-garden", "require-migrations": true }
  });
  assert.equal(parseArguments(["build", "--all"]).options.all, true);
  assert.equal(parseArguments(["test", "--app", "idea-garden", "--env-file", ".env.preview"]).options["env-file"], ".env.preview");
});

test("parses package validation through the public CLI", () => {
  assert.deepEqual(parseArguments(["validate", "packages", "--variant", "browser", "--scope", "changed", "--base", "abc", "--head", "def"]), {
    command: "validate", mode: "packages", options: { variant: "browser", scope: "changed", base: "abc", head: "def" }
  });
  assert.deepEqual(parseArguments(["validate", "packages"]), { command: "validate", mode: "packages", options: {} });
  assert.deepEqual(parseArguments(["validate", "packages", "--package", "@creator-workspace/example"]), {
    command: "validate", mode: "packages", options: { package: "@creator-workspace/example" }
  });
  assert.deepEqual(parseArguments(["validate", "packages", "--all-packages", "--contracts-only"]), {
    command: "validate", mode: "packages", options: { "all-packages": true, "contracts-only": true }
  });
  assert.throws(() => parseArguments(["validate", "packages", "--base", "abc"]), /both --base and --head/);
  assert.throws(() => parseArguments(["validate", "packages", "--base", "abc", "--head", "def"]), /only with --scope changed/);
  assert.throws(() => parseArguments(["validate", "packages", "--package", "x", "--all-packages"]), /either --all-packages or --package/);
  assert.deepEqual(parseArguments(["validate","packages","--scope","changed","--base","abc","--head","def","--skip-dependents"]).options, {scope:"changed",base:"abc",head:"def","skip-dependents":true});
  assert.throws(() => parseArguments(["validate","packages","--scope","changed"]), /requires both --base and --head/);
  assert.throws(() => parseArguments(["validate","packages","--scope","unknown"]), /scope must be all or changed/);
  assert.throws(() => parseArguments(["validate","packages","--skip-dependents","--skip-dependents"]), /may be specified only once/);
});

test("parses named workflow commands and security-separated stages", () => {
  assert.deepEqual(parseArguments(["workflow", "deploy", "--stage", "prepare", "--profile", "preview", "--app", "idea-garden"]), {
    command: "workflow", mode: "deploy", options: { stage: "prepare", profile: "preview", app: "idea-garden" }
  });
  assert.equal(parseArguments(["workflow", "migrate", "apply", "--app", "idea-garden"]).mode, "migrate:apply");
});

test("rejects unsupported selectors, flags and missing values", () => {
  assert.throws(() => parseArguments(["deploy", "--profile"]), /requires a value/);
  assert.throws(() => parseArguments(["deploy", "--all"]), /only for build and test/);
  assert.throws(() => parseArguments(["build", "--all", "--app", "one"]), /either --all or --app/);
  assert.throws(() => parseArguments(["workflow", "deploy", "--unknown", "x"]), /Unsupported option/);
});
