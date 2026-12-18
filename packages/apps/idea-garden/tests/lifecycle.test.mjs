import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build, validate, verify } from "../platform/lifecycle.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const hubUrl = "https://identity-hub.quriospace.workers.dev";

test("Idea Garden lifecycle requires the shared identity hub and declared runtime capabilities", async () => {
  const context = {
    application: { id: "idea-garden" },
    capabilities: {
      "idea-tags": { provides: ["ideas.suggestTags"] },
      turnstile: { provides: ["turnstile.verify"] },
      data: { provides: ["data.select", "data.insert"] },
      ai: { provides: ["ai.generate", "ai.status"] }
    },
    environment: { APP_CONFIG_IDENTITY_HUB_URL: hubUrl },
    paths: { artifact: path.join(root, "dist") }
  };
  assert.deepEqual(await validate(context), {
    valid: true,
    capabilities: ["idea-tags", "turnstile", "data", "ai"],
    databaseSchema: "idea_garden"
  });
  await assert.rejects(
    validate({ ...context, environment: {} }),
    /APP_CONFIG_IDENTITY_HUB_URL/
  );
});

test("Idea Garden lifecycle injects the central Hub URL into its public build config", async () => {
  const previous = process.env.APP_CONFIG_IDENTITY_HUB_URL;
  process.env.APP_CONFIG_IDENTITY_HUB_URL = hubUrl;
  try {
    await build({
      paths: { root, artifact: path.join(root, "dist") },
      source: { commit: "idea-garden-build-test" }
    });
    const config = await readFile(path.join(root, "dist", "config.js"), "utf8");
    assert.match(config, /identityHubUrl/);
    assert.match(config, /identity-hub\.quriospace\.workers\.dev/);
    assert.doesNotMatch(config, /SUPABASE_PUBLISHABLE_KEY/);
    assert.match(config, /;\n$/);
    assert.doesNotMatch(config, /\\n$/);
    const loadedConfig = await import(pathToFileURL(path.join(root, "dist", "config.js")).href + "?build-test");
    assert.equal(loadedConfig.default.identityHubUrl, hubUrl);
    await assert.rejects(readFile(path.join(root, "dist", "build-info.json"), "utf8"), { code: "ENOENT" });
  } finally {
    if (previous === undefined) delete process.env.APP_CONFIG_IDENTITY_HUB_URL;
    else process.env.APP_CONFIG_IDENTITY_HUB_URL = previous;
  }
});

test("Idea Garden verification waits for the deployed revision to become active", async t => {
  let healthRequests = 0;
  t.mock.method(globalThis, "fetch", async input => {
    const pathname = new URL(input).pathname;
    if (pathname === "/") {
      return new Response(null, {
        status: 302,
        headers: { location: "https://idea-garden.example.test/_platform/turnstile/challenge" }
      });
    }
    if (pathname === "/health") {
      healthRequests += 1;
      return Response.json({
        application: "idea-garden",
        status: "ok",
        sourceCommit: healthRequests === 1 ? "previous-revision" : "expected-revision",
        capabilities: ["idea-tags", "turnstile", "data", "ai"]
      });
    }
    if (pathname === "/api/ideas/tags") return Response.json({ error: "Forbidden" }, { status: 403 });
    if (pathname === "/_platform/turnstile/challenge") {
      return new Response('<div class="cf-turnstile" data-action="project_access" data-sitekey="test"></div>');
    }
    return new Response(null, {
      status: 302,
      headers: { location: "https://idea-garden.example.test/_platform/turnstile/challenge" }
    });
  });
  const result = await verify({
    source: { commit: "expected-revision" },
    results: { deployment: { url: "https://idea-garden.example.test" } }
  });
  assert.equal(result.verified, true);
  assert.equal(healthRequests, 2);
});
