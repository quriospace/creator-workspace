import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, validate } from "../platform/lifecycle.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const publicConfig = {
  APP_CONFIG_IDENTITY_PROVIDER_URL: "https://identity-preview.example.supabase.co",
  APP_CONFIG_IDENTITY_PROVIDER_PUBLISHABLE_KEY: "sb_publishable_test_key",
  APP_CONFIG_IDENTITY_TURNSTILE_SITE_KEY: "1x00000000000000000000AA"
};

test("Identity Hub lifecycle validates its central-app boundary and public build settings", async () => {
  const context = {
    application: { id: "identity-hub" },
    capabilities: {},
    environment: publicConfig
  };
  assert.deepEqual(await validate(context), { valid: true, centralIdentityAuthority: true });
  await assert.rejects(
    validate({ ...context, environment: {} }),
    /APP_CONFIG_IDENTITY_PROVIDER_URL/
  );
  await assert.rejects(
    validate({ ...context, capabilities: { unexpected: {} } }),
    /not a runtime capability host/
  );
});

test("Identity Hub lifecycle emits provider-neutral public settings into the browser build", async () => {
  const keys = Object.keys(publicConfig);
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  Object.assign(process.env, publicConfig);
  try {
    await build({
      paths: { root, artifact: path.join(root, "dist") },
      source: { commit: "identity-build-test" }
    });
    const config = await readFile(path.join(root, "dist", "config.js"), "utf8");
    const settings = JSON.parse(config.replace(/^export default /, "").replace(/;\s*$/, ""));
    assert.deepEqual(settings.identityProvider, {
      url: "https://identity-preview.example.supabase.co",
      publishableKey: "sb_publishable_test_key"
    });
    assert.equal(settings.supabaseUrl, undefined);
    assert.equal(settings.supabasePublishableKey, undefined);
    assert.equal(settings.turnstileSiteKey, "1x00000000000000000000AA");
    assert.doesNotMatch(config, /IDENTITY_COOKIE_SECRET/);
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});
