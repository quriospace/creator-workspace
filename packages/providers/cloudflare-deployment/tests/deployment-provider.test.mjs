import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";
import { createDeploymentProvider } from "@creator-workspace/provider-cloudflare-deployment";

const application = { id: "fixture", name: "fixture", version: "1.0.0" };
const environment = {
  CLOUDFLARE_API_TOKEN: "deployment-token",
  CLOUDFLARE_ACCOUNT_ID: "account-id",
  PUBLIC_SITE_KEY: "public-site-key",
  PRIVATE_SITE_SECRET: "private-site-secret",
  SESSION_SIGNING_SECRET: "session-signing-secret"
};
const config = {
  configFile: "./package.json",
  runtimeBindings: {
    variables: ["PUBLIC_SITE_KEY"],
    secrets: ["PRIVATE_SITE_SECRET", "SESSION_SIGNING_SECRET"]
  }
};

function fakeRunner(calls) {
  return (_node, args, options) => {
    calls.push({ args, options });
    return {
      status: 0,
      stdout: args[1] === "deploy" ? "https://fixture.workers.dev\n" : "Successfully created secret.",
      stderr: ""
    };
  };
}

test("Cloudflare adapter reports missing deployment credentials without invoking Wrangler", async () => {
  const calls = [];
  const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
  await assert.rejects(
    () => provider.deploy({
      applicationDirectory: process.cwd(),
      deploymentConfig: { configFile: "./package.json" },
      environment: {},
      application
    }),
    /CLOUDFLARE_API_TOKEN/
  );
  assert.equal(calls.length, 0);
});

test("Cloudflare adapter rejects provider config paths outside the application", async () => {
  const calls = [];
  const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
  await assert.rejects(
    () => provider.deploy({
      applicationDirectory: process.cwd(),
      deploymentConfig: { configFile: "../outside.jsonc" },
      environment,
      application
    }),
    /escapes/
  );
  assert.equal(calls.length, 0);
});

test("Cloudflare adapter installs public variables at deploy and secrets through stdin", async () => {
  const calls = [];
  const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
  const result = await provider.deploy({
    applicationDirectory: process.cwd(),
    deploymentConfig: config,
    environment,
    application
  });

  assert.equal(result.url, "https://fixture.workers.dev");
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0].args.slice(1), [
    "deploy", "--config", process.cwd() + "/package.json", "--var", "PUBLIC_SITE_KEY:public-site-key"
  ]);
  assert.deepEqual(calls.slice(1).map(call => call.args.slice(1)), [
    ["secret", "put", "PRIVATE_SITE_SECRET", "--config", process.cwd() + "/package.json"],
    ["secret", "put", "SESSION_SIGNING_SECRET", "--config", process.cwd() + "/package.json"]
  ]);
  assert.equal(calls[1].options.input, "private-site-secret\n");
  assert.equal(calls[2].options.input, "session-signing-secret\n");
  assert.equal(JSON.stringify(calls.map(call => call.args)).includes("private-site-secret"), false);
  assert.equal(calls[0].options.env.PRIVATE_SITE_SECRET, undefined);
});

test("Cloudflare adapter fails before deployment when a declared runtime value is missing", async () => {
  const calls = [];
  const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
  await assert.rejects(
    () => provider.deploy({
      applicationDirectory: process.cwd(),
      deploymentConfig: config,
      environment: { ...environment, SESSION_SIGNING_SECRET: "" },
      application
    }),
    /runtime secret SESSION_SIGNING_SECRET/
  );
  assert.equal(calls.length, 0);
});

test("Cloudflare adapter rejects invalid runtime binding names", async () => {
  const calls = [];
  const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
  await assert.rejects(
    () => provider.deploy({
      applicationDirectory: process.cwd(),
      deploymentConfig: { configFile: "./package.json", runtimeBindings: { variables: ["BAD-NAME"] } },
      environment,
      application
    }),
    /environment binding names/
  );
  assert.equal(calls.length, 0);
});

test("Cloudflare adapter requires the declared Preview config", async () => {
  const calls = [];
  const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
  await assert.rejects(() => provider.deploy({
    applicationDirectory: process.cwd(), deploymentConfig: config,
    deploymentEnvironment: "preview", environment, application
  }), /previewConfigFile/);
  assert.equal(calls.length, 0);
  const result = await provider.deploy({
    applicationDirectory: path.resolve("../../apps/idea-garden"),
    deploymentConfig: { ...config, configFile: "./wrangler.jsonc", previewConfigFile: "./wrangler.preview.jsonc" },
    deploymentEnvironment: "preview", environment, application
  });
  assert.equal(result.url, "https://fixture.workers.dev");
  assert.equal(calls[0].args[1], "deploy");
  assert.equal(calls[0].args[3], path.resolve("../../apps/idea-garden/wrangler.preview.jsonc"));
});

test("Cloudflare adapter refuses to publish deployment credentials as runtime bindings", async () => {
  const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner([]) });
  await assert.rejects(() => provider.deploy({
    applicationDirectory: process.cwd(),
    deploymentConfig: { ...config, runtimeBindings: { variables: [], secrets: ["CLOUDFLARE_API_TOKEN"] } },
    environment, application
  }), /must not expose deployment or CI credentials/);
});
