import assert from "node:assert/strict";
import test from "node:test";
import { verify } from "../platform/lifecycle.mjs";

const deployment = { source: { commit: "fixture-commit" }, results: { deployment: { url: "https://idea-garden.example.workers.dev" } } };

function mockGateFetch(t, overrides = {}) {
  const requested = [];
  t.mock.method(globalThis, "fetch", async (input, options = {}) => {
    const url = new URL(input);
    requested.push({ pathname: url.pathname, method: options.method || "GET", redirect: options.redirect });
    if (url.pathname === "/") return new Response(null, {
      status: overrides.pageStatus ?? 302,
      headers: { location: "https://idea-garden.example.workers.dev/_platform/turnstile/challenge?return=%2F" }
    });
    if (url.pathname === "/health") return Response.json(
      overrides.health ?? {
        application: "idea-garden",
        status: "ok",
        sourceCommit: "fixture-commit",
        capabilities: ["idea-tags", "turnstile"]
      },
      { status: overrides.healthStatus ?? 200 }
    );
    if (url.pathname === "/api/ideas/tags") return Response.json(
      { error: "Turnstile verification required." },
      { status: overrides.apiStatus ?? 403 }
    );
    if (url.pathname === "/_platform/turnstile/challenge") return new Response(
      '<div class="cf-turnstile" data-sitekey="public-site-key" data-action="project_access"></div>',
      { status: overrides.challengeStatus ?? 200 }
    );
    return new Response(null, {
      status: overrides.assetStatus ?? 302,
      headers: { location: "https://idea-garden.example.workers.dev/_platform/turnstile/challenge?return=%2F" }
    });
  });
  return requested;
}

test("live verification confirms the challenge, health endpoint, protected API and static assets", async t => {
  const requested = mockGateFetch(t);
  const result = await verify(deployment);
  assert.deepEqual(requested.sort((a, b) => a.pathname.localeCompare(b.pathname)), [
    { pathname: "/", method: "GET", redirect: "manual" },
    { pathname: "/_platform/turnstile/challenge", method: "GET", redirect: "manual" },
    { pathname: "/api/ideas/tags", method: "POST", redirect: "manual" },
    { pathname: "/app.js", method: "GET", redirect: "manual" },
    { pathname: "/health", method: "GET", redirect: "manual" },
    { pathname: "/styles.css", method: "GET", redirect: "manual" }
  ]);
  assert.equal(result.verified, true);
  assert.equal(result.pageStatus, 302);
  assert.equal(result.apiStatus, 403);
  assert.equal(result.challengeStatus, 200);
});

test("live verification reports gate or endpoint failures without skipping other checks", async t => {
  const requested = mockGateFetch(t, { apiStatus: 200, assetStatus: 200 });
  await assert.rejects(() => verify(deployment), /did not reject an unauthenticated request|returned HTTP 200/);
  assert.equal(requested.length, 6);
});

test("live verification rejects a deployed revision different from the requested source commit", async t => {
  mockGateFetch(t, {
    health: {
      application: "idea-garden",
      status: "ok",
      sourceCommit: "older-commit",
      capabilities: ["idea-tags", "turnstile"]
    }
  });
  await assert.rejects(() => verify(deployment), /instead of deployed revision fixture-commit/);
});
