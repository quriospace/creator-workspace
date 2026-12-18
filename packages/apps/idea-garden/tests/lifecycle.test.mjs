import assert from "node:assert/strict";
import test from "node:test";
import { verify } from "../platform/lifecycle.mjs";

const deployment = { source: { commit: "fixture-commit" }, results: { deployment: { url: "https://idea-garden.example.workers.dev" } } };

test("live verification checks the page, health, capability endpoint, and static assets", async t => {
  const requested = [];
  t.mock.method(globalThis, "fetch", async (input, options = {}) => {
    const url = new URL(input);
    requested.push({ pathname: url.pathname, method: options.method || "GET" });
    if (url.pathname === "/") return new Response("<html><title>Idea Garden</title></html>", { status: 200 });
    if (url.pathname === "/health") return Response.json({ application: "idea-garden", status: "ok", sourceCommit: "fixture-commit", capabilities: ["idea-tags"] });
    if (url.pathname === "/api/ideas/tags") {
      assert.equal(options.method, "POST");
      assert.deepEqual(JSON.parse(options.body), { title: "Community garden", note: "Shared planting tools" });
      return Response.json({ tags: ["community", "garden", "planting", "shared"] });
    }
    return new Response("asset", { status: 200 });
  });
  const result = await verify(deployment);
  assert.deepEqual(requested.sort((a, b) => a.pathname.localeCompare(b.pathname)), [
    { pathname: "/", method: "GET" },
    { pathname: "/api/ideas/tags", method: "POST" },
    { pathname: "/app.js", method: "GET" },
    { pathname: "/health", method: "GET" },
    { pathname: "/styles.css", method: "GET" }
  ]);
  assert.equal(result.verified, true);
  assert.equal(result.tagsStatus, 200);
});

test("live verification reports endpoint failures without skipping other checks", async t => {
  const requested = [];
  t.mock.method(globalThis, "fetch", async input => {
    const url = new URL(input);
    requested.push(url.pathname);
    if (url.pathname === "/") return new Response("<html><title>Idea Garden</title></html>", { status: 200 });
    if (url.pathname === "/health") return Response.json({ application: "idea-garden", status: "ok", sourceCommit: "fixture-commit", capabilities: ["idea-tags"] });
    if (url.pathname === "/api/ideas/tags") return Response.json({ error: "failed" }, { status: 500 });
    return new Response("asset", { status: 200 });
  });
  await assert.rejects(() => verify(deployment), /\/api\/ideas\/tags returned HTTP 500/);
  assert.deepEqual(requested.sort(), ["/", "/api/ideas/tags", "/app.js", "/health", "/styles.css"]);
});

test("live verification rejects a deployed revision different from the requested source commit", async t => {
  t.mock.method(globalThis, "fetch", async input => {
    const pathname = new URL(input).pathname;
    if (pathname === "/") return new Response("<title>Idea Garden</title>", { status: 200 });
    if (pathname === "/health") return Response.json({ application: "idea-garden", status: "ok", sourceCommit: "older-commit", capabilities: ["idea-tags"] });
    if (pathname === "/api/ideas/tags") return Response.json({ tags: ["community", "garden", "planting", "shared"] });
    return new Response("asset", { status: 200 });
  });
  await assert.rejects(() => verify(deployment), /instead of deployed revision fixture-commit/);
});
