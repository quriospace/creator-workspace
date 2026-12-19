import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { resolveApplicationCapabilities, validateApplicationManifest } from "../src/manifest.mjs";

const valid = {
  name: "@creator-workspace/example",
  version: "1.0.0",
  creatorWorkspace: {
    contractVersion: 1,
    id: "example",
    lifecycle: "./lifecycle.mjs",
    artifact: { directory: "dist", entry: "index.html" },
    deployment: { provider: "@creator-workspace/provider-cloudflare-deployment", config: { configFile: "./wrangler.jsonc" } },
    capabilities: {}
  }
};

async function capabilityVersionSatisfies(actual, expected) {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-semver-"));
  try {
    const packageRoot = path.join(root, "node_modules", "@creator-workspace", "capability-fixture");
    await mkdir(path.join(packageRoot, "src"), { recursive: true });
    await writeFile(path.join(packageRoot, "package.json"), JSON.stringify({
      name: "@creator-workspace/capability-fixture",
      version: actual,
      exports: { ".": "./src/index.mjs", "./package.json": "./package.json" },
      creatorWorkspaceCapability: {
        contractVersion: 1,
        id: "fixture",
        entry: "./src/index.mjs",
        requires: [],
        provides: ["fixture.run"]
      }
    }));
    await writeFile(path.join(packageRoot, "src", "index.mjs"), "export const ready = true;");
    await writeFile(path.join(root, "package.json"), JSON.stringify({ name: "fixture-app", version: "1.0.0" }));
    try {
      await resolveApplicationCapabilities(root, {
        capabilities: { fixture: { package: "@creator-workspace/capability-fixture", version: expected } }
      });
      return true;
    } catch (error) {
      if (error.message.includes("does not satisfy")) return false;
      throw error;
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test("accepts a complete versioned application contract", () => {
  assert.equal(validateApplicationManifest(valid).id, "example");
});

test("rejects an unsupported application contract version", () => {
  assert.throws(() => validateApplicationManifest({
    ...valid,
    creatorWorkspace: { ...valid.creatorWorkspace, contractVersion: 2 }
  }), /contractVersion/);
});

test("rejects invalid capability declarations", () => {
  assert.throws(() => validateApplicationManifest({
    ...valid,
    creatorWorkspace: {
      ...valid.creatorWorkspace,
      capabilities: { "bad id": { package: "some-package", version: "1.0.0" } }
    }
  }), /Invalid capability identifier/);
});

test("does not require a hosting-provider-specific field in the application contract", () => {
  const manifest = structuredClone(valid);
  manifest.creatorWorkspace.deployment = {
    provider: "@creator-workspace/another-provider",
    config: { region: "test" }
  };
  assert.equal(validateApplicationManifest(manifest).deployment.provider, "@creator-workspace/another-provider");
});

test("resolves and validates installed capability packages and their declared dependencies", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-capability-"));
  try {
    const packageRoot = path.join(root, "node_modules", "@creator-workspace", "capability-fixture");
    await mkdir(path.join(packageRoot, "src"), { recursive: true });
    await writeFile(path.join(packageRoot, "package.json"), JSON.stringify({
      name: "@creator-workspace/capability-fixture",
      version: "1.2.0",
      exports: { ".": "./src/index.mjs", "./package.json": "./package.json" },
      creatorWorkspaceCapability: {
        contractVersion: 1,
        id: "fixture",
        entry: "./src/index.mjs",
        requires: ["database"],
        provides: ["fixture.run"]
      }
    }));
    await writeFile(path.join(packageRoot, "src", "index.mjs"), "export const ready = true;");
    await writeFile(path.join(root, "package.json"), JSON.stringify({ name: "fixture-app", version: "1.0.0" }));
    const resolved = await resolveApplicationCapabilities(root, {
      capabilities: { fixture: { package: "@creator-workspace/capability-fixture", version: "^1.0.0" } }
    });
    assert.equal(resolved.fixture.version, "1.2.0");
    assert.deepEqual(resolved.fixture.requires, ["database"]);
    assert.deepEqual(resolved.fixture.provides, ["fixture.run"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("applies npm caret compatibility boundaries for stable and zero-major versions", async () => {
  assert.equal(await capabilityVersionSatisfies("1.9.0", "^1.2.3"), true);
  assert.equal(await capabilityVersionSatisfies("2.0.0", "^1.2.3"), false);
  assert.equal(await capabilityVersionSatisfies("0.2.9", "^0.2.3"), true);
  assert.equal(await capabilityVersionSatisfies("0.3.0", "^0.2.3"), false);
  assert.equal(await capabilityVersionSatisfies("0.0.3", "^0.0.3"), true);
  assert.equal(await capabilityVersionSatisfies("0.0.4", "^0.0.3"), false);
});

test("rejects missing capability packages", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-capability-missing-"));
  try {
    await writeFile(path.join(root, "package.json"), JSON.stringify({ name: "fixture-app", version: "1.0.0" }));
    await assert.rejects(() => resolveApplicationCapabilities(root, {
      capabilities: { absent: { package: "@creator-workspace/capability-absent", version: "1.0.0" } }
    }), /is not installed/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("rejects capability package root export mismatch", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-entry-"));
  try {
    const pkg = path.join(root, "node_modules", "@creator-workspace", "capability-fixture");
    await mkdir(path.join(pkg, "src"), { recursive: true });
    await writeFile(path.join(pkg, "package.json"), JSON.stringify({ name: "@creator-workspace/capability-fixture", version: "1.0.0", exports: { ".": "./src/other.mjs", "./package.json": "./package.json" }, creatorWorkspaceCapability: { contractVersion: 1, id: "fixture", entry: "./src/index.mjs", requires: [], provides: [] } }));
    await writeFile(path.join(pkg, "src", "index.mjs"), "");
    await writeFile(path.join(pkg, "src", "other.mjs"), "");
    await writeFile(path.join(root, "package.json"), JSON.stringify({ name: "fixture-app", version: "1.0.0" }));
    await assert.rejects(() => resolveApplicationCapabilities(root, { capabilities: { fixture: { package: "@creator-workspace/capability-fixture", version: "1.0.0" } } }), /root export must match/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
