import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runApplicationLifecycle } from "../src/lifecycle.mjs";
import { readApplicationManifest } from "../src/manifest.mjs";
import { resolveWithin, inspectArtifact } from "../src/utilities.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "platform-lifecycle-"));
  await mkdir(path.join(root, "dist"));
  await writeFile(path.join(root, "dist", "index.html"), "<main>fixture</main>");
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "fixture-app",
    version: "1.0.0",
    creatorWorkspace: {
      contractVersion: 1,
      id: "fixture-app",
      lifecycle: "./lifecycle.mjs",
      artifact: { directory: "dist", entry: "index.html" },
      deployment: { provider: "fixture-provider", config: { region: "test", options: { tier: "edge" } } },
      capabilities: {}
    }
  }));
  await writeFile(path.join(root, "lifecycle.mjs"), [
    'export async function validate(context) { return { capabilityCount: Object.keys(context.capabilities).length, hasPlatformBag: "platform" in context }; }',
    'export async function prepare() { return "prepared"; }',
    'export async function build(context) { return { hasCloudflareToken: Boolean(context.environment.CLOUDFLARE_API_TOKEN), hasProcessToken: Boolean(process.env.CLOUDFLARE_API_TOKEN), hasGithubSha: Boolean(process.env.GITHUB_SHA), hasSupabaseSecret: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY), hasNpmToken: Boolean(process.env.NPM_TOKEN), sourceCommit: context.source.commit, flag: context.environment.APP_CONFIG_BUILD_FLAG }; }',
    'export async function packageArtifact(context) { return { directory: context.paths.artifact }; }',
    'export async function verify(context) { return { url: context.results.deployment.url, processToken: Boolean(process.env.CLOUDFLARE_API_TOKEN) }; }'
  ].join("\n"));
  return root;
}

test("platform runs generic lifecycle hooks and keeps credentials out of application workers", async () => {
  const root = await fixture();
  try {
    const providerConfigs = [];
    const result = await runApplicationLifecycle({
      applicationDirectory: root,
      mode: "deploy",
      environment: {
        CLOUDFLARE_API_TOKEN: "secret",
        CLOUDFLARE_ACCOUNT_ID: "account",
        GITHUB_SHA: "github-sha",
        SUPABASE_SERVICE_ROLE_KEY: "service-secret",
        NPM_TOKEN: "npm-secret",
        SOURCE_COMMIT: "source-sha",
        APP_CONFIG_BUILD_FLAG: "yes",
        PATH: process.env.PATH,
        HOME: process.env.HOME
      },
      provider: { async deploy(input) { providerConfigs.push(input.deploymentConfig); return { provider: "fixture", url: "https://fixture.example" }; } }
    });
    assert.deepEqual(Object.keys(result.results), ["validate", "prepare", "build", "packageArtifact", "artifact", "deployment", "verify"]);
    assert.deepEqual(providerConfigs, [{ region: "test", options: { tier: "edge" } }]);
    assert.deepEqual(result.results.validate, { capabilityCount: 0, hasPlatformBag: false });
    assert.deepEqual(result.results.build, {
      hasCloudflareToken: false,
      hasProcessToken: false,
      hasGithubSha: false,
      hasSupabaseSecret: false,
      hasNpmToken: false,
      sourceCommit: "source-sha",
      flag: "yes"
    });
    assert.equal(result.source.commit, "source-sha");
    assert.equal(result.artifact.files.includes("index.html"), true);
    assert.deepEqual(result.results.verify, { url: "https://fixture.example", processToken: false });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("build-only lifecycle does not require a deployment provider", async () => {
  const root = await fixture();
  try {
    const result = await runApplicationLifecycle({
      applicationDirectory: root,
      mode: "build",
      environment: { CLOUDFLARE_API_TOKEN: "secret", GITHUB_SHA: "github-sha", APP_CONFIG_BUILD_FLAG: "yes" }
    });
    assert.deepEqual(Object.keys(result.results), ["validate", "prepare", "build", "packageArtifact", "artifact"]);
    assert.equal(result.results.build.hasCloudflareToken, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("artifact inspection requires its declared entry and rejects environment files", async () => {
  const root = await fixture();
  try {
    assert.equal((await inspectArtifact(path.join(root, "dist"))).files.includes("index.html"), true);
    await writeFile(path.join(root, "dist", ".env"), "SECRET=value");
    await assert.rejects(() => inspectArtifact(path.join(root, "dist")), /prohibited path/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("application paths cannot escape their package root", () => {
  assert.throws(() => resolveWithin("/tmp/app", "../outside"), /escapes/);
});

test("artifact inspection rejects a symlinked artifact root and symlinked path components", async () => {
  const root = await fixture();
  const external = await mkdtemp(path.join(os.tmpdir(), "platform-artifact-target-"));
  try {
    await writeFile(path.join(external, "index.html"), "<main>outside</main>");
    await rm(path.join(root, "dist"), { recursive: true, force: true });
    await symlink(external, path.join(root, "dist"), "dir");
    await assert.rejects(
      () => inspectArtifact(path.join(root, "dist"), { applicationRoot: root }),
      /symbolic links/
    );
    await rm(path.join(root, "dist"));
    await symlink(external, path.join(root, "linked-parent"), "dir");
    await assert.rejects(
      () => inspectArtifact(path.join(root, "linked-parent", "dist"), { applicationRoot: root }),
      /symbolic links/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(external, { recursive: true, force: true });
  }
});

test("normalizes artifact entry and rejects traversal or directory entries", async () => {
  const root = await fixture();
  try {
    assert.deepEqual((await inspectArtifact(path.join(root, "dist"), { applicationRoot: root, entry: "index.html" })).files, ["index.html"]);
    await assert.rejects(() => inspectArtifact(path.join(root, "dist"), { applicationRoot: root, entry: "../package.json" }), /canonical relative file path/);
    await mkdir(path.join(root, "dist", "nested"));
    await assert.rejects(() => inspectArtifact(path.join(root, "dist"), { applicationRoot: root, entry: "nested" }), /missing its declared entry/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("normalizes a dot-prefixed artifact entry and rejects parent traversal", async () => {
  const root = await fixture();
  try {
    const manifestPath = path.join(root, "package.json");
    const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(manifestPath, "utf8"));
    manifest.creatorWorkspace.artifact.entry = "./index.html";
    await writeFile(manifestPath, JSON.stringify(manifest));
    assert.equal((await readApplicationManifest(root)).artifactEntryRelative, "index.html");
    manifest.creatorWorkspace.artifact.entry = "../package.json";
    await writeFile(manifestPath, JSON.stringify(manifest));
    await assert.rejects(() => readApplicationManifest(root), /normalized relative path without traversal/);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("deployment lifecycle passes the selected environment to its provider", async () => {
  const root = await fixture();
  try {
    let received = null;
    await runApplicationLifecycle({
      applicationDirectory: root, mode: "deploy", deploymentEnvironment: "preview",
      environment: {},
      provider: { async deploy({ deploymentEnvironment }) { received = deploymentEnvironment; return { url: "https://fixture.workers.dev" }; } }
    });
    assert.equal(received, "preview");
  } finally { await rm(root, { recursive: true, force: true }); }
});
