import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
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
  configFile: "./wrangler.jsonc",
  runtimeBindings: {
    variables: ["PUBLIC_SITE_KEY"],
    secrets: ["PRIVATE_SITE_SECRET", "SESSION_SIGNING_SECRET"]
  }
};

async function createFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-cloudflare-provider-"));
  await mkdir(path.join(root, "dist"));
  await writeFile(path.join(root, "dist", "index.html"), "fixture");
  await writeFile(path.join(root, "wrangler.jsonc"), JSON.stringify({ assets: { directory: "./dist" } }));
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "@example/fixture",
    version: "1.0.0",
    creatorWorkspace: {
      contractVersion: 2,
      id: "fixture",
      artifact: { directory: "dist", entry: "index.html" },
      deployment: { sourceDirectories: [] }
    }
  }));
  return { root, artifactDirectory: path.join(root, "dist") };
}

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
  const fixture = await createFixture();
  try {
    const calls = [];
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    await assert.rejects(() => provider.deploy({
      applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory,
      deploymentConfig: config, environment: {}, application
    }), /CLOUDFLARE_API_TOKEN/);
    assert.equal(calls.length, 0);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter rejects provider config paths outside the application", async () => {
  const fixture = await createFixture();
  try {
    const calls = [];
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    await assert.rejects(() => provider.deploy({
      applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory,
      deploymentConfig: { ...config, configFile: "../outside.jsonc" }, environment, application
    }), /path traversal/);
    assert.equal(calls.length, 0);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter installs public variables at deploy and secrets through stdin", async () => {
  const fixture = await createFixture();
  try {
    const calls = [];
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    const result = await provider.deploy({ applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: config, environment, application });
    assert.equal(result.url, "https://fixture.workers.dev");
    assert.equal(calls.length, 3);
    assert.deepEqual(calls[0].args.slice(1), [
      "deploy", "--config", path.join(fixture.root, "wrangler.jsonc"), "--var", "PUBLIC_SITE_KEY:public-site-key"
    ]);
    assert.deepEqual(calls.slice(1).map(call => call.args.slice(1)), [
      ["secret", "put", "PRIVATE_SITE_SECRET", "--config", path.join(fixture.root, "wrangler.jsonc")],
      ["secret", "put", "SESSION_SIGNING_SECRET", "--config", path.join(fixture.root, "wrangler.jsonc")]
    ]);
    assert.equal(calls[1].options.input, "private-site-secret\n");
    assert.equal(calls[2].options.input, "session-signing-secret\n");
    assert.equal(JSON.stringify(calls.map(call => call.args)).includes("private-site-secret"), false);
    assert.equal(calls[0].options.env.PRIVATE_SITE_SECRET, undefined);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter fails before deployment when a declared runtime value is missing", async () => {
  const fixture = await createFixture();
  try {
    const calls = [];
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    await assert.rejects(() => provider.deploy({
      applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: config,
      environment: { ...environment, SESSION_SIGNING_SECRET: "" }, application
    }), /runtime secret SESSION_SIGNING_SECRET/);
    assert.equal(calls.length, 0);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter rejects invalid runtime binding names", async () => {
  const fixture = await createFixture();
  try {
    const calls = [];
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    await assert.rejects(() => provider.deploy({
      applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory,
      deploymentConfig: { configFile: "./wrangler.jsonc", runtimeBindings: { variables: ["BAD-NAME"] } },
      environment, application
    }), /environment binding names/);
    assert.equal(calls.length, 0);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});
