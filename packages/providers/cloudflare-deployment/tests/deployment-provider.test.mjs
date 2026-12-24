import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { readFileSync, realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createDeploymentProvider } from "@creator-workspace/provider-cloudflare-deployment";

const application = { id: "fixture", name: "fixture", version: "1.0.0" };
const environment = {
  CLOUDFLARE_API_TOKEN: "deployment-token", CLOUDFLARE_ACCOUNT_ID: "account-id",
  PUBLIC_SITE_KEY: "public-site-key", PRIVATE_SITE_SECRET: "private-site-secret",
  SESSION_SIGNING_SECRET: "session-signing-secret"
};
const config = { configFile: "./wrangler.jsonc", runtimeBindings: { variables: ["PUBLIC_SITE_KEY"], secrets: ["PRIVATE_SITE_SECRET", "SESSION_SIGNING_SECRET"] } };

async function createFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-cloudflare-provider-"));
  await mkdir(path.join(root, "dist"));
  await writeFile(path.join(root, "dist", "index.html"), "fixture");
  await writeFile(path.join(root, "wrangler.jsonc"), JSON.stringify({
    workers_dev: true, routes: [{ pattern: "fixture.example.com/*", zone_name: "example.com" }],
    custom_domains: [{ hostname: "fixture.example.com" }], assets: { directory: "./dist" }
  }));
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "@example/fixture", version: "1.0.0",
    creatorWorkspace: { contractVersion: 2, id: "fixture", artifact: { directory: "dist", entry: "index.html" }, deployment: { sourceDirectories: [] } }
  }));
  return { root: realpathSync(root), artifactDirectory: realpathSync(path.join(root, "dist")) };
}
function fakeRunner(calls, { failSecret = null, failActivation = false, failRollback = false } = {}) {
  return (_node, args, options) => {
    const command = args[1], configIndex = args.indexOf("--config");
    const configPath = configIndex >= 0 ? args[configIndex + 1] : null;
    const stagedConfig = configPath?.includes(".unpublished-") ? JSON.parse(readFileSync(configPath, "utf8")) : null;
    calls.push({ args, options, configPath, stagedConfig });
    const isActivation = command === "deploy" && configPath?.endsWith("wrangler.jsonc");
    const isRollback = command === "deploy" && stagedConfig && calls.filter(call => call.args[1] === "deploy").length > 2;
    if (command === "secret" && args[3] === failSecret) return { status: 1, stdout: "", stderr: "secret upload failed" };
    if (isActivation && failActivation) return { status: 1, stdout: "", stderr: "activation failed" };
    if (isRollback && failRollback) return { status: 1, stdout: "", stderr: "rollback failed" };
    return { status: 0, stdout: command === "deploy" && isActivation ? "https://fixture.workers.dev\n" : "", stderr: "" };
  };
}

test("Cloudflare adapter reports missing deployment credentials without invoking Wrangler", async () => {
  const fixture = await createFixture();
  try {
    const calls = [], provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    await assert.rejects(() => provider.deploy({ applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: config, environment: {}, application }), /CLOUDFLARE_API_TOKEN/);
    assert.equal(calls.length, 0);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter rejects provider config paths outside the application", async () => {
  const fixture = await createFixture();
  try {
    const calls = [], provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    await assert.rejects(() => provider.deploy({ applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: { ...config, configFile: "../outside.jsonc" }, environment, application }), /path traversal/);
    assert.equal(calls.length, 0);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter installs secrets before activating Worker routes", async () => {
  const fixture = await createFixture();
  try {
    const calls = [];
    const events = [];
    const provider = await createDeploymentProvider({
      wranglerEntry: "/fake/wrangler.mjs",
      run: fakeRunner(calls)
    });
    const result = await provider.deploy({
      applicationDirectory: fixture.root,
      artifactDirectory: fixture.artifactDirectory,
      deploymentConfig: config,
      environment,
      application,
      operationId: "operation-1",
      events: { publish: event => events.push(event) }
    });
    assert.equal(result.url, "https://fixture.workers.dev");
    assert.ok(events.some(event =>
      event.type === "operation.output" &&
      event.data.chunk.includes("Deploying fixture")
    ));
    assert.ok(events.some(event =>
      event.type === "operation.output" &&
      event.data.chunk.includes("https://fixture.workers.dev")
    ));
    assert.equal(calls.length, 4);
    assert.equal(calls[0].args[1], "deploy");
    assert.equal(calls[0].stagedConfig.workers_dev, false);
    assert.equal("routes" in calls[0].stagedConfig, false);
    assert.equal("custom_domains" in calls[0].stagedConfig, false);
    assert.deepEqual(calls.slice(1, 3).map(call => call.args.slice(1)), [
      ["secret", "put", "PRIVATE_SITE_SECRET", "--config", calls[0].configPath],
      ["secret", "put", "SESSION_SIGNING_SECRET", "--config", calls[0].configPath]
    ]);
    assert.equal(calls[1].options.input, "private-site-secret\n");
    assert.equal(calls[2].options.input, "session-signing-secret\n");
    assert.equal(calls[3].configPath, path.join(fixture.root, "wrangler.jsonc"));
    assert.equal(calls[3].args[1], "deploy");
    assert.equal(JSON.stringify(calls.map(call => call.args)).includes("private-site-secret"), false);
    assert.equal(calls[0].options.env.PRIVATE_SITE_SECRET, undefined);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter leaves a staged Worker unpublished when secret installation fails", async () => {
  const fixture = await createFixture();
  try {
    const calls = [], provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls, { failSecret: "PRIVATE_SITE_SECRET" }) });
    await assert.rejects(() => provider.deploy({ applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: config, environment, application }), /Wrangler secret failed/);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].stagedConfig.workers_dev, false);
    assert.equal(calls.some(call => call.args[1] === "deploy" && call.configPath.endsWith("wrangler.jsonc")), false);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter disables Worker exposure again when activation fails", async () => {
  const fixture = await createFixture();
  try {
    const calls = [], provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls, { failActivation: true }) });
    await assert.rejects(() => provider.deploy({ applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: config, environment, application }), /redeployed with workers_dev and routes disabled/);
    assert.equal(calls.length, 5);
    assert.equal(calls[4].stagedConfig.workers_dev, false);
    assert.equal("routes" in calls[4].stagedConfig, false);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter reports when activation rollback also fails", async () => {
  const fixture = await createFixture();
  try {
    const calls = [], provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls, { failActivation: true, failRollback: true }) });
    await assert.rejects(() => provider.deploy({ applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: config, environment, application }), /exposure rollback also failed.*disable its workers.dev endpoint and routes immediately/);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter fails before deployment when a declared runtime value is missing", async () => {
  const fixture = await createFixture();
  try {
    const calls = [], provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    await assert.rejects(() => provider.deploy({ applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: config, environment: { ...environment, SESSION_SIGNING_SECRET: "" }, application }), /runtime secret SESSION_SIGNING_SECRET/);
    assert.equal(calls.length, 0);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});

test("Cloudflare adapter rejects invalid runtime binding names", async () => {
  const fixture = await createFixture();
  try {
    const calls = [], provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    await assert.rejects(() => provider.deploy({ applicationDirectory: fixture.root, artifactDirectory: fixture.artifactDirectory, deploymentConfig: { configFile: "./wrangler.jsonc", runtimeBindings: { variables: ["BAD-NAME"] } }, environment, application }), /environment binding names/);
    assert.equal(calls.length, 0);
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});


test("Cloudflare dry run builds the deployment without uploading a Worker or writing secrets", async () => {
  const fixture = await createFixture();
  try {
    const calls = [], events = [];
    const provider = await createDeploymentProvider({
      wranglerEntry: "/fake/wrangler.mjs",
      run: fakeRunner(calls)
    });
    const result = await provider.deploy({
      applicationDirectory: fixture.root,
      artifactDirectory: fixture.artifactDirectory,
      deploymentConfig: config,
      environment,
      application,
      operationId: "dry-run-operation",
      dryRun: true,
      events: { publish: event => events.push(event) }
    });
    assert.equal(result.dryRun, true);
    assert.equal(result.uploaded, false);
    assert.equal(result.url, null);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].args[1], "deploy");
    assert.ok(calls[0].args.includes("--dry-run"));
    assert.equal(calls.some(call => call.args[1] === "secret"), false);
    assert.ok(events.some(event => event.type === "operation.output" && event.data.chunk.includes("Dry run for fixture")));
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});
