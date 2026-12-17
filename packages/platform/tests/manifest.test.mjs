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
    deployment: { provider: "@creator-workspace/provider-cloudflare", config: { configFile: "./wrangler.jsonc" } },
    capabilities: {}
  }
};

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

test("resolves and validates installed capability packages", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "workspace-capability-"));
  try {
    const packageRoot = path.join(root, "node_modules", "@creator-workspace", "capability-fixture");
    await mkdir(path.join(packageRoot, "src"), { recursive: true });
    await writeFile(path.join(packageRoot, "package.json"), JSON.stringify({
      name: "@creator-workspace/capability-fixture",
      version: "1.2.0",
      exports: { "./package.json": "./package.json" },
      creatorWorkspaceCapability: {
        contractVersion: 1,
        id: "fixture",
        entry: "./src/index.mjs",
        provides: ["fixture.run"]
      }
    }));
    await writeFile(path.join(packageRoot, "src", "index.mjs"), "export const ready = true;");
    await writeFile(path.join(root, "package.json"), JSON.stringify({ name: "fixture-app", version: "1.0.0" }));
    const resolved = await resolveApplicationCapabilities(root, {
      capabilities: { fixture: { package: "@creator-workspace/capability-fixture", version: "^1.0.0" } }
    });
    assert.equal(resolved.fixture.version, "1.2.0");
    assert.deepEqual(resolved.fixture.provides, ["fixture.run"]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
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
