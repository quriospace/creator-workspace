import assert from "node:assert/strict";
import test from "node:test";
import { parseArguments } from "../src/cli.mjs";

test("parses operation and profile options", () => {
  assert.deepEqual(parseArguments(["deploy", "--profile", "preview", "--artifact", "dist"]), {
    command: "deploy", mode: undefined, options: { profile: "preview", artifact: "dist" }
  });
});
test("parses migration plan and apply as explicit subcommands", () => {
  assert.equal(parseArguments(["migrate", "plan", "--profile", "preview"]).mode, "plan");
  assert.equal(parseArguments(["migrate", "apply", "--profile", "production"]).mode, "apply");
});
test("parses app discovery and workspace build/test selectors", () => {
  assert.deepEqual(parseArguments(["apps", "list", "--json"]), { command: "apps", mode: "list", options: { json: true } });
  assert.equal(parseArguments(["build", "--all"]).options.all, true);
  assert.equal(parseArguments(["test", "--app", "idea-garden", "--env-file", ".env.preview"]).options["env-file"], ".env.preview");
});
test("rejects unsafe all-target deployment and migration selection", () => {
  assert.throws(() => parseArguments(["deploy", "--all", "--profile", "preview", "--artifact", "dist"]), /only for build and test/);
  assert.throws(() => parseArguments(["migrate", "apply", "--all", "--profile", "production"]), /only for build and test/);
});
test("rejects conflicting selectors and missing option values", () => {
  assert.throws(() => parseArguments(["build", "--all", "--app", "one"]), /either --all or --app/);
  assert.throws(() => parseArguments(["deploy", "--profile"]), /requires a value/);
});
