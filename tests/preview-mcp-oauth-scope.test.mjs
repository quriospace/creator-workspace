import assert from "node:assert/strict";
import testCase from "node:test";
import { readFileSync } from "node:fs";
import { renderConsentScopes, withRequiredMcpScope } from "../src/preview-mcp-oauth-scopes.mjs";

testCase("authorization always requests mcp:access when the client omits scopes", () => {
  const request = { clientId: "test-client", scope: [] };
  const scoped = withRequiredMcpScope(request);
  assert.deepEqual(scoped.scope, ["mcp:access"]);
  assert.deepEqual(request.scope, []);
});

testCase("authorization preserves requested scopes and does not duplicate mcp:access", () => {
  const request = { scope: ["offline_access", "mcp:access", "offline_access"] };
  const scoped = withRequiredMcpScope(request);
  assert.deepEqual(scoped.scope, ["offline_access", "mcp:access"]);
});

testCase("consent page submits mcp:access as mandatory while optional scopes remain selectable", () => {
  const html = renderConsentScopes(["offline_access"]);
  assert.match(html, /type="checkbox" form="mcp-oauth-authorization" checked disabled/);
  assert.match(html, /mcp:access \(required\)/);
  assert.match(html, /type="hidden" form="mcp-oauth-authorization" name="scope" value="mcp:access"/);
  assert.match(html, /name="scope" value="offline_access" checked/);
});

testCase("consent scope rendering escapes client-controlled scope labels and values", () => {
  const html = renderConsentScopes(['custom"<scope>']);
  assert.match(html, /custom&quot;&lt;scope&gt;/);
  assert.doesNotMatch(html, /custom"<scope>/);
});

testCase("consent scope controls are explicitly associated with the authorization form", () => {
  const source = readFileSync(new URL("../src/preview-mcp-oauth.ts", import.meta.url), "utf8");
  assert.ok(source.includes('<form id="mcp-oauth-authorization" method="post"'));
  const helper = readFileSync(new URL("../src/preview-mcp-oauth-scopes.mjs", import.meta.url), "utf8");
  assert.match(helper, /type="hidden" form="mcp-oauth-authorization" name="scope" value=/);
  assert.match(helper, /type="checkbox" form="mcp-oauth-authorization" name="scope" value=/);
});

testCase("OAuth authorization returns callback URLs as same-origin JSON for scripted form submission", () => {
  const source = readFileSync(new URL("../src/preview-mcp-oauth.ts", import.meta.url), "utf8");
  assert.match(source, /request\.headers\.get\("accept"\)\?\.includes\("application\/json"\)/);
  assert.match(source, /JSON\.stringify\(\{ redirectTo \}\)/);
  assert.match(source, /authorizationRedirect\(request, redirectTo, approved\.headers\)/);
  assert.match(source, /authorizationRedirect\(request, denied\.redirectTo, denied\.headers\)/);
});
