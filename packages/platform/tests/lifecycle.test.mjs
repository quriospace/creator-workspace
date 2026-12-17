import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { runApplicationLifecycle } from "../src/lifecycle.mjs";
import { resolveWithin, inspectArtifact } from "../src/utilities.mjs";

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "platform-lifecycle-"));
  await mkdir(path.join(root, "dist"));
  await writeFile(path.join(root, "dist", "index.html"), "<main>fixture</main>");
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "fixture-app",
    version: "1.0.0",
    creatorPlatform: { lifecycle: "./lifecycle.mjs", artifact: "dist" }
  }));
  await writeFile(path.join(root, "lifecycle.mjs"), [
    'export async function validate() { return "validated"; }',
    'export async function prepare() { return "prepared"; }',
    'export async function build(context) { return { hasContextToken: Boolean(context.environment.CLOUDFLARE_API_TOKEN), hasProcessToken: Boolean(process.env.CLOUDFLARE_API_TOKEN), hasGithubSha: Boolean(process.env.GITHUB_SHA), hasSupabaseSecret: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY), hasNpmToken: Boolean(process.env.NPM_TOKEN), sourceCommit: context.source.commit, flag: context.environment.BUILD_FLAG }; }',
    'export async function packageArtifact(context) { return context.platform.inspectArtifact(context.paths.artifact); }',
    'export async function deployPrepare() { return { config: "wrangler.jsonc" }; }',
    'export async function verify(context) { return { url: context.results.deployment.url, processToken: Boolean(process.env.CLOUDFLARE_API_TOKEN) }; }'
  ].join("\n"));
  return root;
}

test("platform runs hooks in order and keeps provider credentials out of lifecycle worker environments", async () => {
  const root = await fixture();
  try {
    const events = [];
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
        BUILD_FLAG: "yes"
      },
      provider: { async deploy() { events.push("deploy"); return { url: "https://fixture.workers.dev" }; } }
    });
    assert.deepEqual(Object.keys(result.results), ["validate", "prepare", "build", "packageArtifact", "artifact", "deployPrepare", "deployment", "verify"]);
    assert.deepEqual(events, ["deploy"]);
    assert.deepEqual(result.results.build, {
      hasContextToken: false,
      hasProcessToken: false,
      hasGithubSha: false,
      hasSupabaseSecret: false,
      hasNpmToken: false,
      sourceCommit: "source-sha",
      flag: "yes"
    });
    assert.equal(result.source.commit, "source-sha");
    assert.equal(result.artifact.files.includes("index.html"), true);
    assert.deepEqual(result.results.verify, { url: "https://fixture.workers.dev", processToken: false });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("build-only lifecycle skips deployment hooks and strips credentials/context", async () => {
  const root = await fixture();
  try {
    const result = await runApplicationLifecycle({
      applicationDirectory: root,
      mode: "build",
      environment: {
        CLOUDFLARE_API_TOKEN: "secret",
        GITHUB_SHA: "github-sha",
        SUPABASE_SERVICE_ROLE_KEY: "service-secret",
        NPM_TOKEN: "npm-secret",
        BUILD_FLAG: "yes"
      }
    });
    assert.deepEqual(Object.keys(result.results), ["validate", "prepare", "build", "packageArtifact", "artifact"]);
    assert.deepEqual(result.results.build, {
      hasContextToken: false,
      hasProcessToken: false,
      hasGithubSha: false,
      hasSupabaseSecret: false,
      hasNpmToken: false,
      sourceCommit: null,
      flag: "yes"
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("artifact inspection requires index.html and rejects environment files", async () => {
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
