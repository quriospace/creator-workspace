import assert from "node:assert/strict";
import test from "node:test";
import { buildChromeDevToolsCommand } from "../command.mjs";
test("builds the Cloudflare CDP endpoint from the provider session ID", () => {
  const result = buildChromeDevToolsCommand({ CLOUDFLARE_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
    BROWSER_PROVIDER_SESSION_ID: "provider-session-123", CLOUDFLARE_API_TOKEN: "test-token" });
  assert.ok(["npx", "npx.cmd"].includes(result.command));
  assert.equal(result.args[result.args.indexOf("--wsEndpoint") + 1],
    "wss://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/browser-run/devtools/browser/provider-session-123");
  assert.deepEqual(JSON.parse(result.args[result.args.indexOf("--wsHeaders") + 1]), { Authorization: "Bearer test-token" });
});
test("rejects missing or malformed connection credentials", () => {
  assert.throws(() => buildChromeDevToolsCommand({}), /CLOUDFLARE_ACCOUNT_ID/);
  assert.throws(() => buildChromeDevToolsCommand({ CLOUDFLARE_ACCOUNT_ID: "bad",
    BROWSER_PROVIDER_SESSION_ID: "id", CLOUDFLARE_API_TOKEN: "token" }), /CLOUDFLARE_ACCOUNT_ID/);
});
