import assert from "node:assert/strict";
import testCase from "node:test";
import { renderTurnstileWidget, verifyTurnstile } from "../src/preview-mcp-oauth-turnstile.mjs";
import { toSameOriginFormAction } from "../src/preview-mcp-oauth-scopes.mjs";

testCase("authorization widget explicitly submits the Turnstile token with the form", () => {
  const widget = renderTurnstileWidget("site-key", "mcp_oauth_authorize");
  assert.match(widget.html, /id="cf-turnstile-response" type="hidden" name="cf-turnstile-response"/);
  assert.match(widget.html, /data-response-field="false"/);
  assert.match(widget.html, /data-callback="onMcpTurnstileSuccess"/);
  assert.match(widget.html, /data-expired-callback="onMcpTurnstileExpired"/);
  assert.match(widget.html, /responseField\.value=token/);
  assert.match(widget.html, /authorizeButton\.disabled=true/);
  const submitHandler = widget.html.slice(widget.html.indexOf('form.addEventListener("submit",'));
  assert.match(submitHandler, /event\.preventDefault\(\)/);
  assert.match(submitHandler, /form\.dataset\.submitting="true"/);
  assert.match(submitHandler, /new FormData\(form\)/);
  assert.match(submitHandler, /headers:\{Accept:"application\/json"\}/);
  assert.match(submitHandler, /redirect:"error"/);
  assert.match(submitHandler, /response\.json\(\)/);
  assert.match(submitHandler, /window\.location\.assign\(result\.redirectTo\)/);
  assert.doesNotMatch(submitHandler, /authorizeButton\.disabled/);
  assert.doesNotMatch(submitHandler, /event\.submitter\.value==="deny"\)return/);
  assert.match(widget.html, new RegExp('<script nonce="' + widget.nonce + '">'));
});

testCase("missing Turnstile response is distinguished before Siteverify", async () => {
  let called = false;
  const result = await verifyTurnstile("", new Request("https://preview.example/_oauth/authorize"), "secret", "mcp_oauth_authorize", async () => {
    called = true;
    return Response.json({ success: true });
  });
  assert.deepEqual(result, { ok: false, reason: "missing", errorCodes: [] });
  assert.equal(called, false);
});

testCase("valid Siteverify response must match action and request hostname", async () => {
  const result = await verifyTurnstile("fresh-token", new Request("https://preview.example/_oauth/authorize"), "secret", "mcp_oauth_authorize", async (url, init) => {
    assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
    assert.equal(init.body.get("response"), "fresh-token");
    return Response.json({ success: true, action: "mcp_oauth_authorize", hostname: "preview.example" });
  });
  assert.deepEqual(result, { ok: true });
});

testCase("duplicate or expired Turnstile token is classified for a fresh challenge", async () => {
  const result = await verifyTurnstile("used-token", new Request("https://preview.example/_oauth/authorize"), "secret", "mcp_oauth_authorize", async () =>
    Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] })
  );
  assert.deepEqual(result, { ok: false, reason: "expired", errorCodes: ["timeout-or-duplicate"] });
});

testCase("Turnstile action and hostname mismatches are rejected", async () => {
  const action = await verifyTurnstile("token", new Request("https://preview.example/_oauth/authorize"), "secret", "mcp_oauth_authorize", async () =>
    Response.json({ success: true, action: "wrong", hostname: "preview.example" })
  );
  const hostname = await verifyTurnstile("token", new Request("https://preview.example/_oauth/authorize"), "secret", "mcp_oauth_authorize", async () =>
    Response.json({ success: true, action: "mcp_oauth_authorize", hostname: "other.example" })
  );
  assert.deepEqual(action, { ok: false, reason: "rejected", errorCodes: [] });
  assert.deepEqual(hostname, { ok: false, reason: "rejected", errorCodes: [] });
});

testCase("Siteverify outage is not misreported as an expired token", async () => {
  const result = await verifyTurnstile("token", new Request("https://preview.example/_oauth/authorize"), "secret", "mcp_oauth_authorize", async () =>
    new Response("unavailable", { status: 503 })
  );
  assert.deepEqual(result, { ok: false, reason: "unavailable", errorCodes: [] });
});

testCase("authorization form posts to a same-origin relative URL under form-action self", () => {
  assert.equal(toSameOriginFormAction("https://preview.example/_oauth/authorize?client_id=abc"), "/_oauth/authorize?client_id=abc");
  assert.equal(toSameOriginFormAction("https://preview.example/_oauth/authorize"), "/_oauth/authorize");
});
