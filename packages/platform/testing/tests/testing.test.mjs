import assert from "node:assert/strict";
import test from "node:test";
import { resolveProfile } from "@creator-workspace/platform-contracts";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runLiveTests } from "../src/testing.mjs";

test("live testing rejects unsupported target profiles", () => {
  assert.throws(() => resolveProfile({ deployment: { profiles: {} } }, "development"), /explicit preview or production/);
});

test("standalone live tests explain how to use deploy-and-verify when no target URL is configured", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-live-url-"));
  try {
    const manifest = {
      name: "@example/live-app",
      version: "1.0.0",
      devDependencies: { "@example/provider": "1.0.0" },
      creatorWorkspaceApp: {
        contractVersion: 2,
        id: "live-app",
        artifact: { directory: "dist", entry: "index.html" },
        build: { command: "node", args: [] },
        tests: { local: [], live: { preview: "./live.mjs", production: "./live.mjs" } },
        deployment: {
          provider: "@example/provider",
          profiles: {
            preview: { configFile: "./wrangler.preview.jsonc" },
            production: { configFile: "./wrangler.jsonc" }
          }
        }
      }
    };
    await writeFile(path.join(root, "package.json"), JSON.stringify(manifest));
    await writeFile(path.join(root, "live.mjs"), "export async function runLiveTests(){return {verified:true};}");
    await assert.rejects(
      runLiveTests({ applicationDirectory: root, profile: "preview", environment: {} }),
      /run cw workflow deploy --app live-app --profile preview/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("live test modules cannot read deployment secrets from process.env", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-live-env-"));
  const key = "CW_TEST_DEPLOYMENT_SECRET";
  const previous = process.env[key];
  process.env[key] = "must-be-hidden";
  try {
    const manifest = {
      name: "@example/live-app",
      version: "1.0.0",
      devDependencies: { "@example/provider": "1.0.0" },
      creatorWorkspaceApp: {
        contractVersion: 2,
        id: "live-app",
        artifact: { directory: "dist", entry: "index.html" },
        build: { command: "node", args: [] },
        tests: { local: [], live: { preview: "./live.mjs", production: "./live.mjs" } },
        deployment: {
          provider: "@example/provider",
          profiles: {
            preview: { configFile: "./wrangler.preview.jsonc" },
            production: { configFile: "./wrangler.jsonc" }
          }
        }
      }
    };
    await writeFile(path.join(root, "package.json"), JSON.stringify(manifest));
    await writeFile(path.join(root, "live.mjs"), 'export async function runLiveTests({baseUrl,sourceCommit}){return {verified:true,baseUrl,environmentBaseUrl:process.env.APP_BASE_URL??null,secret:process.env.CW_TEST_DEPLOYMENT_SECRET??null,sourceCommit:sourceCommit??null};}');
    const result = await runLiveTests({
      applicationDirectory: root,
      profile: "preview",
      sourceCommit: "abc123",
      environment: { ...process.env, APP_BASE_URL: "https://deployed.example", LIVE_APP_APP_BASE_URL: "https://stale.example", SOURCE_COMMIT: "abc123", [key]: "must-be-hidden" }
    });
    assert.equal(result.data.live.baseUrl, "https://deployed.example");
    assert.equal(result.data.live.environmentBaseUrl, "https://deployed.example");
    assert.equal(result.data.live.secret, null);
    assert.equal(result.data.live.sourceCommit, "abc123");
    assert.equal(result.sourceCommit, "abc123");
    assert.equal(process.env[key], "must-be-hidden");
  } finally {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
    await rm(root, { recursive: true, force: true });
  }
});
