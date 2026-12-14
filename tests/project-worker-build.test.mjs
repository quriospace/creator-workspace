import assert from "node:assert/strict";
import test from "node:test";
import { projectWorkerConfig, projectWorkerName } from "../scripts/project-worker-config.mjs";

test("project Worker names are deterministic and namespaced", () => {
  assert.equal(projectWorkerName("home"), "creator-home");
  assert.equal(projectWorkerName("idea-garden"), "creator-idea-garden");
  assert.throws(() => projectWorkerName("../bad"), /Invalid project ID/);
  assert.throws(() => projectWorkerName("workspace-kit"), /reserved workspace Worker/);
});

test("Production project Worker config has no Preview-only AI binding", () => {
  const config = projectWorkerConfig("home", "production");
  assert.equal(config.name, "creator-home");
  assert.equal(config.main, "./_worker.js");
  assert.equal(config.assets.directory, "./assets");
  assert.deepEqual(config.previews, {});
});

test("Preview project Worker config uses Preview-only AI configuration", () => {
  const config = projectWorkerConfig("idea-garden", "preview");
  assert.deepEqual(config.previews, {
    ai: { binding: "AI" },
    vars: { AI_ENABLED: "true", AI_MODEL: "@cf/meta/llama-3.1-8b-instruct-fast" }
  });
  assert.equal(config.name, "creator-idea-garden");
});

test("Worker names respect Cloudflare DNS label length", () => {
  assert.throws(() => projectWorkerName("a".repeat(60)), /DNS label limit/);
});
