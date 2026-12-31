import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runLiveValidation } from "../src/workflow.mjs";

async function createLiveApplication() {
  const workspaceRoot = await mkdtemp(path.join(os.tmpdir(), "cw-validation-live-"));
  const applicationRoot = path.join(workspaceRoot, "packages", "apps", "live-app");
  await mkdir(path.join(applicationRoot, "dist"), { recursive: true });
  await writeFile(path.join(workspaceRoot, "package.json"), JSON.stringify({
    name: "@example/workspace",
    version: "1.0.0",
    creatorWorkspace: {
      contractVersion: 1,
      workspaces: [],
      applications: { roots: ["packages/apps"] }
    }
  }));
  await writeFile(path.join(applicationRoot, "package.json"), JSON.stringify({
    name: "@example/live-app",
    version: "1.0.0",
    dependencies: { "@example/deployment": "1.0.0" },
    creatorWorkspaceApp: {
      contractVersion: 2,
      id: "live-app",
      artifact: { directory: "dist", entry: "index.html" },
      build: { command: "npm", args: ["run", "build"] },
      tests: { live: { preview: "./live.mjs", production: "./live.mjs" } },
      deployment: {
        provider: "@example/deployment",
        profiles: {
          preview: { configFile: "./wrangler.preview.jsonc" },
          production: { configFile: "./wrangler.jsonc" }
        }
      }
    }
  }));
  await writeFile(path.join(applicationRoot, "dist", "index.html"), "fixture");
  await writeFile(path.join(applicationRoot, "wrangler.preview.jsonc"), "{}");
  await writeFile(path.join(applicationRoot, "wrangler.jsonc"), "{}");
  await writeFile(path.join(applicationRoot, "live.mjs"), `export async function runLiveTests({ application, profile, baseUrl, sourceCommit }) {
    return {
      verified: true,
      applicationId: application.id,
      profile,
      baseUrl,
      sourceCommit,
      secret: process.env.CW_TEST_DEPLOYMENT_SECRET ?? null
    };
  }`);
  return workspaceRoot;
}

test("live validation rejects unsupported profiles", async () => {
  const workspaceRoot = await createLiveApplication();
  try {
    const operation = await runLiveValidation({
      applicationId: "live-app",
      workspaceRoot,
      profile: "development",
      environment: { APP_BASE_URL: "https://deployed.example" }
    });
    assert.equal(operation.status, "failure");
    assert.match(operation.data.validation.results[0].diagnostic, /explicit preview or production/);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("standalone live validation explains how to deploy when no URL is configured", async () => {
  const workspaceRoot = await createLiveApplication();
  try {
    const operation = await runLiveValidation({
      applicationId: "live-app",
      workspaceRoot,
      profile: "preview",
      environment: {}
    });
    assert.equal(operation.status, "failure");
    assert.match(operation.data.validation.results[0].diagnostic, /run cw workflow deploy --app live-app --profile preview/);
  } finally {
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});

test("live validation preserves the application contract and propagates the resolved source revision", async () => {
  const workspaceRoot = await createLiveApplication();
  const secretName = "CW_TEST_DEPLOYMENT_SECRET";
  const previousSecret = process.env[secretName];
  process.env[secretName] = "ambient-secret";
  try {
    const operation = await runLiveValidation({
      applicationId: "live-app",
      workspaceRoot,
      profile: "preview",
      sourceCommit: "workflow-revision",
      environment: {
        PATH: process.env.PATH || "",
        HOME: os.homedir(),
        APP_BASE_URL: "https://deployed.example",
        SOURCE_COMMIT: "environment-revision",
        [secretName]: "ambient-secret"
      }
    });
    const result = operation.data.validation;

    assert.equal(operation.operation, "test:live");
    assert.equal(result.status, "success");
    assert.deepEqual(result.results.map(item => item.checkId), ["live-tests"]);
    assert.equal(result.results[0].sourceCommit, "workflow-revision");
    assert.deepEqual(result.results[0].data.live, {
      verified: true,
      applicationId: "live-app",
      profile: "preview",
      baseUrl: "https://deployed.example",
      sourceCommit: "workflow-revision",
      secret: null
    });
    assert.equal(process.env[secretName], "ambient-secret");
  } finally {
    if (previousSecret === undefined) delete process.env[secretName];
    else process.env[secretName] = previousSecret;
    await rm(workspaceRoot, { recursive: true, force: true });
  }
});
