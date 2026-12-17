import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const agentInstructions = read("AGENTS.md");
const sessionPlaybook = read("governance/SESSION_PLAYBOOK.md");

test("repository instructions require one consolidated commit per task or review iteration", () => {
  assert.match(agentInstructions, /One assigned task or review iteration produces one consolidated commit by default\./);
  assert.match(sessionPlaybook, /One assigned task or review iteration means one consolidated commit:/);
});

test("multi-file changes use one Git Data API commit and an expected-SHA ref update", () => {
  assert.match(agentInstructions, /Use the Git Data API \(create blobs, one tree, one commit, then advance the branch ref with an expected-SHA check\) when a task changes multiple files\./);
  assert.match(agentInstructions, /Do not use separate Contents API writes for a multi-file task/);
  assert.match(sessionPlaybook, /use Git Data API blobs\/tree\/commit plus an expected-SHA ref update for multi-file changes\./);
});

test("multiple commits require explicit justification or authorization", () => {
  assert.match(agentInstructions, /Multiple commits require explicit justification and authorization\./);
  assert.match(sessionPlaybook, /Multiple commits need explicit authorization\./);
});
