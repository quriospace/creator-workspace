import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { deployApplicationArtifact } from "../src/deployment.mjs";

test("artifact deployment uses trusted provider without executing application lifecycle hooks", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "platform-artifact-deploy-"));
  try {
    await mkdir(path.join(root, "dist"), { recursive: true });
    await writeFile(path.join(root, "package.json"), JSON.stringify({
      name: "fixture-app",
      version: "1.0.0",
      creatorWorkspace: {
        contractVersion: 1,
        id: "fixture-app",
        lifecycle: "./lifecycle.mjs",
        artifact: { directory: "dist", entry: "index.html" },
        deployment: {
          provider: "@creator-workspace/provider-cloudflare-deployment",
          config: { configFile: "./wrangler.jsonc" }
        },
        capabilities: {}
      }
    }));
    await writeFile(path.join(root, "lifecycle.mjs"), 'throw new Error("PR lifecycle must not execute in the deployment job");');
    await writeFile(path.join(root, "wrangler.jsonc"), "{}");
    await writeFile(path.join(root, "dist", "index.html"), "<!doctype html><title>fixture</title>");
    let received;
    const result = await deployApplicationArtifact({
      applicationDirectory: root,
      deploymentEnvironment: "preview",
      environment: { SOURCE_COMMIT: "a".repeat(40) },
      provider: {
        async deploy(args) {
          received = args;
          return { url: "https://fixture-preview.workers.dev" };
        }
      }
    });
    assert.equal(received.deploymentEnvironment, "preview");
    assert.equal(received.application.id, "fixture-app");
    assert.equal(received.artifactDirectory, path.join(root, "dist"));
    assert.equal(result.source.commit, "a".repeat(40));
    assert.equal(result.results.deployment.url, "https://fixture-preview.workers.dev");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
