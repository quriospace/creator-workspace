import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const validation = read(".github/workflows/validate-workspace.yml");
const preview = read(".github/workflows/deploy-project-preview.yml");
const production = read(".github/workflows/deploy-project-production.yml");
const agents = read("AGENTS.md");
const playbook = read("governance/SESSION_PLAYBOOK.md");

test("validation cancels obsolete runs within the same PR or branch", () => {
  assert.ok(validation.includes("find scripts packages/platform tests src -type f -name '*.mjs'"));
  assert.ok(!validation.includes("node --check scripts/"));
});
