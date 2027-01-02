import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import path from "node:path";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { planWorkspaceMaterialization } from "@creator-workspace/platform-registry";
import { materializeWorkspaceGraph } from "../src/prepare.mjs";
import { cleanWorkspaceArtifacts } from "../src/clean.mjs";

async function workspace(root, name, workspaces = [], applicationRoots = ["packages/apps"]) {
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name, version: "1.0.0",
    creatorWorkspace: { contractVersion: 1, workspaces, applications: { roots: applicationRoots } }
  }));
}

async function cleanupApplication(root, id) {
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "@example/" + id,
    version: "1.0.0",
    dependencies: { "@example/deployment": "1.0.0" },
    creatorWorkspaceApp: {
      contractVersion: 2,
      id,
      artifact: { directory: "dist", entry: "index.html" },
      build: { command: "node", args: ["-e", "process.exit(0)"] },
      tests: { live: { preview: "./tests/live.mjs", production: "./tests/live.mjs" } },
      deployment: {
        provider: "@example/deployment",
        profiles: {
          preview: { configFile: "./wrangler.preview.jsonc" },
          production: { configFile: "./wrangler.jsonc" }
        }
      }
    }
  }));
}

function git(args, cwd, env = process.env) {
  const result = spawnSync("git", args, { cwd, env, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return result.stdout.trim();
}
import { spawnSync } from "node:child_process";

test("materializes transitive local and remote workspaces and verifies pinned non-default commits", async () => {
  const boundary = await mkdtemp(path.join(os.tmpdir(), "cw-workspaces-"));
  const primary = path.join(boundary, "primary");
  const platform = path.join(boundary, "creator-workspace");
  const remotes = path.join(boundary, "remotes", "quriospace");
  const config = path.join(boundary, "gitconfig");
  try {
    await workspace(primary, "example-primary", [
      { path: "../creator-workspace", repository: "quriospace/creator-workspace", ref: "main" },
      { path: "../main-workspace", repository: "quriospace/main-workspace", ref: "main" },
      { path: "../pinned-workspace", repository: "quriospace/pinned-workspace", ref: "0000000000000000000000000000000000000000" }
    ]);
    await workspace(platform, "creator-workspace");
    await mkdir(remotes, { recursive: true });

    async function createRemote(name, feature = false) {
      const working = path.join(boundary, name + "-working");
      const remote = path.join(remotes, name + ".git");
      await mkdir(working, { recursive: true });
      git(["init", "--bare", remote]);
      git(["init", working]);
      git(["config", "user.name", "Workspace tests"], working);
      git(["config", "user.email", "tests@example.invalid"], working);
      await writeFile(path.join(working, "revision.txt"), "main\n");
      const remoteManifest = {
        name: "@example/" + name,
        version: "1.0.0",
        ...(name === "main-workspace" ? {
          creatorWorkspace: {
            contractVersion: 1,
            workspaces: [{ path: "nested", repository: "quriospace/nested-workspace", ref: "main" }]
          }
        } : {})
      };
      await writeFile(path.join(working, "package.json"), JSON.stringify(remoteManifest));
      git(["add", "revision.txt", "package.json"], working);
      git(["commit", "-m", "main revision"], working);
      git(["branch", "-M", "main"], working);
      git(["remote", "add", "origin", remote], working);
      git(["push", "-u", "origin", "main"], working);
      let revision;
      if (feature) {
        git(["checkout", "-b", "feature/pinned"], working);
        await writeFile(path.join(working, "revision.txt"), "feature\n");
        git(["commit", "-am", "feature-only revision"], working);
        git(["push", "-u", "origin", "feature/pinned"], working);
        revision = git(["rev-parse", "HEAD"], working);
      }
      return revision;
    }

    await createRemote("main-workspace");
    await createRemote("nested-workspace");
    const pinnedRevision = await createRemote("pinned-workspace", true);
    const manifest = JSON.parse(await readFile(path.join(primary, "package.json"), "utf8"));
    manifest.creatorWorkspace.workspaces[2].ref = pinnedRevision;
    await writeFile(path.join(primary, "package.json"), JSON.stringify(manifest));
    await writeFile(config, '[url "file://' + remotes + '/"]\n\tinsteadOf = https://github.com/quriospace/\n');

    const graph = await materializeWorkspaceGraph({
      workspaceRoot: primary,
      boundary,
      platformRoot: platform,
      environment: { ...process.env, GIT_CONFIG_GLOBAL: config }
    });
    assert.equal(graph.platformRoot, await realpath(platform));
    assert.deepEqual(graph.workspaces.map(item => path.basename(item.root)).sort(), [
      "creator-workspace", "main-workspace", "nested", "pinned-workspace", "primary"
    ]);
    const actual = git(["rev-parse", "HEAD"], path.join(boundary, "pinned-workspace"));
    assert.equal(actual, pinnedRevision);
    assert.equal(await readFile(path.join(boundary, "pinned-workspace", "revision.txt"), "utf8"), "feature\n");
  } finally {
    await rm(boundary, { recursive: true, force: true });
  }
});

test("rejects an intermediate symlink before materializing a registered workspace", async () => {
  const boundary = await mkdtemp(path.join(os.tmpdir(), "cw-workspaces-link-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-workspaces-outside-"));
  const primary = path.join(boundary, "primary");
  try {
    await workspace(primary, "example-primary", ["../linked/child"]);
    await workspace(path.join(outside, "child"), "outside-child");
    await symlink(outside, path.join(boundary, "linked"));
    await assert.rejects(
      planWorkspaceMaterialization({ workspaceRoot: primary, boundary }),
      /symbolic-link component/
    );
  } finally {
    await rm(boundary, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("rejects pre-existing remote targets unless the platform explicitly trusts the bootstrap root", async () => {
  const boundary = await mkdtemp(path.join(os.tmpdir(), "cw-workspaces-trust-"));
  const primary = path.join(boundary, "primary");
  const remote = path.join(boundary, "remote");
  try {
    await workspace(primary, "example-primary", [
      { path: "../remote", repository: "quriospace/remote", ref: "main" }
    ]);
    await workspace(remote, "untrusted-existing");
    await assert.rejects(
      planWorkspaceMaterialization({ workspaceRoot: primary, boundary }),
      /refusing to trust pre-existing contents/
    );
    const plan = await planWorkspaceMaterialization({
      workspaceRoot: primary, boundary, trustedWorkspaceRoots: [remote]
    });
    assert.equal(plan.workspaces[0].action, "existing");
  } finally { await rm(boundary, { recursive: true, force: true }); }
});

test("cleans generated workspace, package and application artifacts without removing source or config", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-clean-"));
  const appRoot = path.join(root, "packages", "apps", "example");
  const packageRoot = path.join(root, "packages", "example-package");
  try {
    await workspace(root, "cleanup-workspace");
    await mkdir(path.join(appRoot, "src"), { recursive: true });
    await cleanupApplication(appRoot, "example");
    await writeFile(path.join(appRoot, "src", "index.mjs"), "source");
    await mkdir(packageRoot, { recursive: true });
    const packageManifest = { name: "@example/package", version: "1.0.0" };
    await writeFile(path.join(packageRoot, "package.json"), JSON.stringify(packageManifest));
    const generated = [
      path.join(root, "node_modules"), path.join(root, "dist"),
      path.join(packageRoot, "node_modules"), path.join(packageRoot, "dist"),
      ...["node_modules", "dist", ".wrangler", ".creator-workspace"].map(name => path.join(appRoot, name))
    ];
    for (const directory of generated) {
      await mkdir(directory, { recursive: true });
      await writeFile(path.join(directory, "generated.txt"), "generated");
    }

    const removed = await cleanWorkspaceArtifacts(root);
    assert.equal(removed.length, 5);
    assert.deepEqual((await readdir(appRoot)).sort(), ["node_modules", "package.json", "src"]);
    for (const directory of [
      path.join(root, "node_modules"),
      path.join(packageRoot, "node_modules"),
      path.join(appRoot, "node_modules")
    ]) {
      assert.equal(await readFile(path.join(directory, "generated.txt"), "utf8"), "generated");
    }
    assert.equal(await readFile(path.join(appRoot, "src", "index.mjs"), "utf8"), "source");
    assert.equal(await readFile(path.join(packageRoot, "package.json"), "utf8"), JSON.stringify(packageManifest));
    assert.deepEqual(await cleanWorkspaceArtifacts(root), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});


test("cleanup honors every configured application root", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-clean-roots-"));
  try {
    await workspace(root, "cleanup-workspace", [], ["packages/apps", "apps"]);
    for (const applicationRoot of ["packages/apps/first", "apps/second"]) {
      const appRoot = path.join(root, applicationRoot);
      await cleanupApplication(appRoot, path.basename(appRoot));
      const artifact = path.join(appRoot, "dist", "generated.txt");
      await mkdir(path.dirname(artifact), { recursive: true });
      await writeFile(artifact, "generated");
    }
    assert.equal((await cleanWorkspaceArtifacts(root)).length, 2);
    await assert.rejects(readFile(path.join(root, "packages/apps/first/dist/generated.txt")), { code: "ENOENT" });
    await assert.rejects(readFile(path.join(root, "apps/second/dist/generated.txt")), { code: "ENOENT" });
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("cleanup rejects symlinked application roots and their parents", async () => {
  for (const parentLink of [false, true]) {
    const root = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-clean-link-"));
    const external = await mkdtemp(path.join(os.tmpdir(), "cw-workspace-clean-external-"));
    try {
      await workspace(root, "cleanup-workspace");
      const appRoot = parentLink ? path.join(external, "apps") : external;
      await mkdir(path.join(appRoot, "example", "dist"), { recursive: true });
      const artifact = path.join(appRoot, "example", "dist", "generated.txt");
      await writeFile(artifact, "keep");
      if (parentLink) {
        await symlink(external, path.join(root, "packages"), "dir");
      } else {
        await mkdir(path.join(root, "packages"), { recursive: true });
        await symlink(external, path.join(root, "packages", "apps"), "dir");
      }
      await assert.rejects(cleanWorkspaceArtifacts(root), /symbolic-link component/);
      assert.equal(await readFile(artifact, "utf8"), "keep");
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(external, { recursive: true, force: true });
    }
  }
});
