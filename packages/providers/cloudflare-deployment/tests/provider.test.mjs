import assert from "node:assert/strict";
import test from "node:test";
import { createDeploymentProvider } from "@creator-workspace/provider-cloudflare-deployment";

test("Cloudflare adapter reports missing credentials without invoking Wrangler", async () => {
  const provider = await createDeploymentProvider({ applicationDirectory: process.cwd() });
  await assert.rejects(
    () => provider.deploy({
      applicationDirectory: process.cwd(),
      deploymentConfig: { configFile: "./wrangler.jsonc" },
      environment: {},
      application: { id: "fixture", name: "fixture", version: "1.0.0" }
    }),
    /CLOUDFLARE_API_TOKEN/
  );
});

test("Cloudflare adapter rejects provider config paths outside the application", async () => {
  const provider = await createDeploymentProvider({ applicationDirectory: process.cwd() });
  await assert.rejects(
    () => provider.deploy({
      applicationDirectory: process.cwd(),
      deploymentConfig: { configFile: "../outside.jsonc" },
      environment: { CLOUDFLARE_API_TOKEN: "token", CLOUDFLARE_ACCOUNT_ID: "account" },
      application: { id: "fixture", name: "fixture", version: "1.0.0" }
    }),
    /escapes/
  );
});
