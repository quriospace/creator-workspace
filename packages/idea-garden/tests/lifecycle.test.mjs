import assert from "node:assert/strict";
import test from "node:test";
import { verify } from "../platform/lifecycle.mjs";

const deployment = {
  results: {
    deployment: { url: "https://idea-garden.example.workers.dev" }
  }
};

test("live verification checks the page, health endpoint, and static assets", async t => {
  const requested = [];
  t.mock.method(globalThis, "fetch", async input => {
    const url = new URL(input);
    requested.push(url.pathname);
    if (url.pathname === "/") {
      return new Response("<html><title>Idea Garden</title></html>", { status: 200 });
    }
    if (url.pathname === "/health") {
      return Response.json({ application: "idea-garden", status: "ok" });
    }
    return new Response("asset", { status: 200 });
  });

  const result = await verify(deployment);

  assert.deepEqual(requested.sort(), ["/", "/app.js", "/health", "/styles.css"]);
  assert.deepEqual(result, {
    verified: true,
    url: "https://idea-garden.example.workers.dev",
    pageStatus: 200,
    healthStatus: 200,
    appScriptStatus: 200,
    stylesStatus: 200
  });
});

test("live verification reports a root failure without skipping health and asset checks", async t => {
  const requested = [];
  t.mock.method(globalThis, "fetch", async input => {
    const url = new URL(input);
    requested.push(url.pathname);
    if (url.pathname === "/") return new Response("not found", { status: 404 });
    if (url.pathname === "/health") {
      return Response.json({ application: "idea-garden", status: "ok" });
    }
    return new Response("asset", { status: 200 });
  });

  await assert.rejects(
    () => verify(deployment),
    /\/ returned HTTP 404/
  );
  assert.deepEqual(requested.sort(), ["/", "/app.js", "/health", "/styles.css"]);
});
