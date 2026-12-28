import assert from "node:assert/strict";
import test from "node:test";
import { resolveSourceCommit } from "../src/source-revision.mjs";

test("CI revision takes precedence over local Git metadata", () => {
  const calls = [];
  assert.equal(resolveSourceCommit({
    applicationRoot: "/apps/selected",
    environment: { SOURCE_COMMIT: "workflow-sha", GITHUB_SHA: "github-sha" },
    execute: (...args) => { calls.push(args); return { status: 0, stdout: "local-sha\n" }; }
  }), "workflow-sha");
  assert.equal(resolveSourceCommit({
    applicationRoot: "/apps/selected",
    environment: { GITHUB_SHA: "github-sha" },
    execute: (...args) => { calls.push(args); return { status: 0, stdout: "local-sha\n" }; }
  }), "github-sha");
  assert.equal(calls.length, 0);
});

test("local revision is read from the selected app's owning repository", () => {
  const calls = [];
  assert.equal(resolveSourceCommit({
    applicationRoot: "/checkouts/creator-workspace/packages/apps/idea-garden",
    environment: {},
    execute: (...args) => {
      calls.push(args);
      return { status: 0, stdout: "owning-repository-sha\n" };
    }
  }), "owning-repository-sha");
  assert.equal(calls[0][0], "git");
  assert.deepEqual(calls[0][1], ["rev-parse", "HEAD"]);
  assert.equal(calls[0][2].cwd, "/checkouts/creator-workspace/packages/apps/idea-garden");
});

test("missing Git metadata returns null instead of blocking deployment", () => {
  assert.equal(resolveSourceCommit({
    applicationRoot: "/not-a-checkout",
    environment: {},
    execute: () => ({ status: 128, stdout: "", stderr: "not a git repository" })
  }), null);
});
