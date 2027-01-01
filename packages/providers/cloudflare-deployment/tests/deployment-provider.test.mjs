import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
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
const config = { configFile: "./wrangler.jsonc", runtimeBindings: { variables: ["PUBLIC_SITE_KEY", "APP_ID"], secrets: ["PRIVATE_SITE_SECRET", "SESSION_SIGNING_SECRET"] } };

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
    creatorWorkspaceApp: { contractVersion: 2, id: "fixture", artifact: { directory: "dist", entry: "index.html" }, deployment: { sourceDirectories: [] } }
  }));
  return { root: realpathSync(root), artifactDirectory: realpathSync(path.join(root, "dist")) };
}
function fakeRunner(calls, { failDeploy = false } = {}) {
  return (_node, args, options) => {
    const command = args[1];
    const configIndex = args.indexOf("--config");
    const secretsIndex = args.indexOf("--secrets-file");
    const secretsFilePath = secretsIndex >= 0 ? args[secretsIndex + 1] : null;
    const configPath = configIndex >= 0 ? args[configIndex + 1] : null;
    calls.push({
      args,
      options,
      configPath,
      secretsFilePath,
      secretsFileContent: secretsFilePath
        ? JSON.parse(readFileSync(secretsFilePath, "utf8"))
        : null,
      secretsFileMode: secretsFilePath
        ? statSync(secretsFilePath).mode & 0o777
        : null
    });
    if (command === "deploy" && failDeploy) {
      return { status: 1, stdout: "", stderr: "deployment failed" };
    }
    return {
      status: 0,
      stdout: command === "deploy" ? "https://fixture.workers.dev\n" : "",
      stderr: ""
    };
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

test("Cloudflare adapter deploys the Worker and declared secrets in one Wrangler operation", async () => {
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
    assert.equal(calls.length, 1);
    assert.equal(calls[0].args[1], "deploy");
    assert.equal(calls[0].configPath, path.join(fixture.root, "wrangler.jsonc"));
    assert.ok(calls[0].args.includes("APP_ID:fixture"));
    assert.deepEqual(calls[0].secretsFileContent, {
      PRIVATE_SITE_SECRET: "private-site-secret",
      SESSION_SIGNING_SECRET: "session-signing-secret"
    });
    assert.equal(calls[0].secretsFileMode, 0o600);
    assert.ok(calls[0].args.includes("--secrets-file"));
    assert.equal(calls[0].options.env.PRIVATE_SITE_SECRET, undefined);
    assert.equal(calls[0].args.includes("private-site-secret"), false);
    assert.equal(calls[0].args.includes("session-signing-secret"), false);
    assert.equal(existsSync(calls[0].secretsFilePath), false);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("Cloudflare adapter treats SOURCE_COMMIT as optional observability metadata", async () => {
  const fixture = await createFixture();
  try {
    const calls = [];
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: fakeRunner(calls) });
    const result = await provider.deploy({
      applicationDirectory: fixture.root,
      artifactDirectory: fixture.artifactDirectory,
      deploymentConfig: { ...config, runtimeBindings: { variables: ["SOURCE_COMMIT", "APP_ID"], secrets: [] } },
      environment,
      application
    });
    assert.equal(result.sourceCommit, null);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].args.includes("APP_ID:fixture"));
    assert.equal(calls[0].args.some(argument => String(argument).startsWith("SOURCE_COMMIT:")), false);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("Cloudflare adapter removes its temporary secrets file when deployment fails", async () => {
  const fixture = await createFixture();
  try {
    const calls = [];
    const provider = await createDeploymentProvider({
      wranglerEntry: "/fake/wrangler.mjs",
      run: fakeRunner(calls, { failDeploy: true })
    });
    await assert.rejects(() => provider.deploy({
      applicationDirectory: fixture.root,
      artifactDirectory: fixture.artifactDirectory,
      deploymentConfig: config,
      environment,
      application
    }), /Wrangler deploy failed/);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].args[1], "deploy");
    assert.equal(existsSync(calls[0].secretsFilePath), false);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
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
      environment: {},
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
    assert.equal(calls[0].args.includes("--var"), false);
    assert.equal(calls[0].args.includes("--secrets-file"), false);
    assert.equal(calls[0].options.env.CLOUDFLARE_API_TOKEN, undefined);
    assert.equal(calls[0].options.env.CLOUDFLARE_ACCOUNT_ID, undefined);
    assert.equal(calls.some(call => call.args[1] === "secret"), false);
    assert.ok(events.some(event => event.type === "operation.output" && event.data.chunk.includes("Dry run for fixture")));
  } finally { await rm(fixture.root, { recursive: true, force: true }); }
});
