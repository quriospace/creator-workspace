import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm, access, realpath } from "node:fs/promises";
import { mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createDeploymentProvider } from "../src/deployment-provider.mjs";

const application = { id: "fixture", name: "Fixture", version: "1.0.0" };
const environment = {
  CLOUDFLARE_API_TOKEN: "deployment-token",
  CLOUDFLARE_ACCOUNT_ID: "account-id"
};
const deploymentConfig = {
  configFile: "./wrangler.jsonc",
  runtimeBindings: { variables: [], secrets: [] }
};

async function createFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-wrangler-tmp-"));
  await mkdir(path.join(root, "dist"));
  await writeFile(path.join(root, "dist", "index.html"), "fixture");
  await writeFile(path.join(root, "wrangler.jsonc"), JSON.stringify({
    assets: { directory: "./dist" }
  }));
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "@example/fixture",
    version: "1.0.0",
    creatorWorkspaceApp: {
      contractVersion: 2,
      id: "fixture",
      artifact: { directory: "dist", entry: "index.html" },
      deployment: { sourceDirectories: [] }
    }
  }));
  return realpath(root);
}

async function runDryRun(root, run) {
  const provider = await createDeploymentProvider({
    wranglerEntry: "/fake/wrangler.mjs",
    run
  });
  return provider.deploy({
    applicationDirectory: root,
    artifactDirectory: path.join(root, "dist"),
    deploymentConfig,
    environment,
    application,
    dryRun: true
  });
}

test("removes Wrangler's empty tmp parent after a deployment command exits", async () => {
  const root = await createFixture();
  const temporaryDirectory = path.join(root, ".wrangler", "tmp");
  try {
    await runDryRun(root, () => {
      mkdirSync(temporaryDirectory, { recursive: true });
      return { status: 0, stdout: "", stderr: "" };
    });
    await assert.rejects(access(temporaryDirectory), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("preserves a non-empty Wrangler tmp directory owned by another process", async () => {
  const root = await createFixture();
  const activeDirectory = path.join(root, ".wrangler", "tmp", "active-session");
  try {
    await runDryRun(root, () => {
      mkdirSync(activeDirectory, { recursive: true });
      return { status: 0, stdout: "", stderr: "" };
    });
    await access(activeDirectory);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
