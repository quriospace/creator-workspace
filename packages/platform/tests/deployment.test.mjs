import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadDeploymentProvider } from "../src/deployment.mjs";

async function fixture({ dependencies = {}, contractVersion = 1, id = "fixture" } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "platform-provider-"));
  const providerRoot = path.join(root, "node_modules", "fixture-provider");
  await mkdir(path.join(providerRoot, "src"), { recursive: true });
  await writeFile(path.join(root, "package.json"), JSON.stringify({
    name: "fixture-app",
    version: "1.0.0",
    dependencies: { "fixture-provider": "file:node_modules/fixture-provider" }
  }));
  await writeFile(path.join(providerRoot, "package.json"), JSON.stringify({
    name: "fixture-provider",
    version: "1.0.0",
    type: "module",
    exports: { ".": "./src/index.mjs", "./package.json": "./package.json" },
    creatorWorkspaceProvider: { contractVersion, id },
    dependencies
  }));
  await writeFile(path.join(providerRoot, "src", "index.mjs"),
    'export async function createDeploymentProvider() { return { deploy: async () => ({ url: "https://fixture.example" }) }; }');
  return { root, providerRoot };
}

test("platform resolves and loads the provider declared by the application", async () => {
  const { root } = await fixture();
  try {
    const provider = await loadDeploymentProvider({
      applicationDirectory: root,
      providerPackage: "fixture-provider"
    });
    assert.deepEqual(await provider.deploy(), { url: "https://fixture.example" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("platform installs dependencies declared by the selected provider", async () => {
  const { root, providerRoot } = await fixture({ dependencies: { "fixture-runtime": "1.0.0" } });
  try {
    let installedPath;
    await loadDeploymentProvider({
      applicationDirectory: root,
      providerPackage: "fixture-provider",
      async installDependencies(value) { installedPath = value; }
    });
    assert.equal(installedPath, providerRoot);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("platform rejects providers with an unsupported contract version", async () => {
  const { root } = await fixture({ contractVersion: 2 });
  try {
    await assert.rejects(
      () => loadDeploymentProvider({ applicationDirectory: root, providerPackage: "fixture-provider" }),
      /provider contract v1/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("platform rejects invalid provider package names before resolving paths", async () => {
  const { root } = await fixture();
  try {
    await assert.rejects(
      () => loadDeploymentProvider({ applicationDirectory: root, providerPackage: "../outside" }),
      /valid deployment provider package name/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("platform reports a provider package that is not installed", async () => {
  const { root } = await fixture();
  try {
    await assert.rejects(
      () => loadDeploymentProvider({ applicationDirectory: root, providerPackage: "missing-provider" }),
      /is not installed/
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
