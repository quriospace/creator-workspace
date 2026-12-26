import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { realpathSync } from "node:fs";
import test from "node:test";
import { createDeploymentProvider } from "../src/deployment-provider.mjs";

async function createFixture(prefix) {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  await mkdir(path.join(root, "dist"));
  await writeFile(path.join(root, "dist", "index.html"), "ok");
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "@example/app",
    version: "1.0.0",
    creatorWorkspaceApp: {
      contractVersion: 2, id: "fixture",
      artifact: { directory: "dist", entry: "index.html" },
      deployment: { sourceDirectories: [] }
    }
  }));
  return realpathSync(root);
}
const artifact = root => path.join(root, "dist");
const environment = { CLOUDFLARE_API_TOKEN: "token", CLOUDFLARE_ACCOUNT_ID: "account" };
const application = { id: "fixture", name: "Fixture", version: "1.0.0" };

test("deployment credentials cannot be declared as Worker runtime bindings", async () => {
  const root = await createFixture("cw-provider-bindings-");
  try {
    const calls = [];
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: (_node, args) => { calls.push(args); return { status: 0, stdout: "", stderr: "" }; } });
    await assert.rejects(() => provider.deploy({
      applicationDirectory: root, artifactDirectory: artifact(root),
      deploymentConfig: { configFile: "./package.json", runtimeBindings: { variables: ["CLOUDFLARE_API_TOKEN"], secrets: [] } },
      environment, application
    }), /cannot be installed/);
    assert.equal(calls.length, 0);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("deployment config paths cannot traverse symlinked directories", async () => {
  const root = await createFixture("cw-provider-root-");
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-provider-outside-"));
  try {
    await writeFile(path.join(outside, "wrangler.jsonc"), "{}");
    await symlink(outside, path.join(root, "linked"), "dir");
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: () => ({ status: 0, stdout: "", stderr: "" }) });
    await assert.rejects(() => provider.deploy({
      applicationDirectory: root, artifactDirectory: artifact(root),
      deploymentConfig: { configFile: "./linked/wrangler.jsonc", runtimeBindings: { variables: [], secrets: [] } },
      environment, application
    }), /symbolic links/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("Wrangler main and asset paths must match contained application declarations", async () => {
  const root = await createFixture("cw-wrangler-paths-");
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-wrangler-outside-"));
  try {
    await writeFile(path.join(outside, "index.mjs"), "export default {};");
    await symlink(outside, path.join(root, "worker"), "dir");
    await writeFile(path.join(root, "wrangler.jsonc"), JSON.stringify({ main: "./worker/index.mjs", assets: { directory: "./dist" } }));
    const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(path.join(root, "package.json"), "utf8"));
    manifest.creatorWorkspaceApp.deployment.sourceDirectories = ["worker"];
    await writeFile(path.join(root, "package.json"), JSON.stringify(manifest));
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: () => ({ status: 0, stdout: "", stderr: "" }) });
    await assert.rejects(() => provider.deploy({
      applicationDirectory: root, artifactDirectory: artifact(root),
      deploymentConfig: { configFile: "./wrangler.jsonc", runtimeBindings: { variables: [], secrets: [] } },
      environment, application
    }), /symbolic links/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("accepts JSONC comments and trailing commas while validating Wrangler paths", async () => {
  const root = await createFixture("cw-wrangler-jsonc-");
  try {
    await mkdir(path.join(root, "worker"));
    await writeFile(path.join(root, "worker", "index.mjs"), "export default {};");
    await writeFile(path.join(root, "wrangler.jsonc"), '{\n  // app worker\n  "assets": { "directory": "./dist", },\n}');
    const provider = await createDeploymentProvider({ wranglerEntry: "/fake/wrangler.mjs", run: () => ({ status: 0, stdout: "https://example.workers.dev", stderr: "" }) });
    const result = await provider.deploy({
      applicationDirectory: root, artifactDirectory: artifact(root),
      deploymentConfig: { configFile: "./wrangler.jsonc", runtimeBindings: { variables: [], secrets: [] } },
      environment, application, profile: "preview"
    });
    assert.equal(result.url, "https://example.workers.dev");
  } finally { await rm(root, { recursive: true, force: true }); }
});
