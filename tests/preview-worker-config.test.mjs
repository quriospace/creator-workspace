import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/create-preview-wrangler-config.mjs", import.meta.url));
function run(env) {
  const cwd = mkdtempSync(path.join(os.tmpdir(), "kit-preview-config-"));
  try {
    const result = spawnSync(process.execPath, [script], { cwd, env: { ...process.env, ...env }, encoding: "utf8" });
    const configFile = path.join(cwd, "wrangler.preview.jsonc");
    return { ...result, config: result.status === 0 ? JSON.parse(readFileSync(configFile, "utf8")) : null };
  } finally { rmSync(cwd, { recursive: true, force: true }); }
}

test("Preview defaults to no inference bindings", () => {
  const result = run({ PR_NUMBER: "42", PREVIEW_AI_ENABLED: "false", PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID: "" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.config.vars.AI_ENABLED, "false");
  assert.equal("ai" in result.config, false);
  assert.equal("ratelimits" in result.config, false);
  assert.equal(result.config.assets.binding, "ASSETS");
});

test("AI can be enabled only with a dedicated Preview limiter namespace", () => {
  const result = run({ PR_NUMBER: "42", PREVIEW_AI_ENABLED: "true", PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID: "987654321" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.config.vars.AI_ENABLED, "true");
  assert.deepEqual(result.config.ai, { binding: "AI" });
  assert.equal(result.config.ratelimits[0].name, "AI_RATE_LIMITER");
  assert.equal(result.config.ratelimits[0].namespace_id, "987654321");
  assert.deepEqual(result.config.ratelimits[0].simple, { limit: 5, period: 60 });
});

test("AI enablement fails closed when the Preview limiter namespace is missing", () => {
  const result = run({ PR_NUMBER: "42", PREVIEW_AI_ENABLED: "true", PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID: "" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /requires a dedicated Preview-only/);
});

test("invalid namespace IDs and PR numbers are rejected", () => {
  assert.notEqual(run({ PR_NUMBER: "42", PREVIEW_AI_ENABLED: "false", PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID: "production" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "nope", PREVIEW_AI_ENABLED: "false", PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID: "" }).status, 0);
  assert.notEqual(run({ PR_NUMBER: "0", PREVIEW_AI_ENABLED: "false", PREVIEW_AI_RATE_LIMIT_NAMESPACE_ID: "" }).status, 0);
});
