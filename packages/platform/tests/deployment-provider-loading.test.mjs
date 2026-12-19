import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { loadDeploymentProvider } from "../src/deployment.mjs";

const packageName = "@creator-workspace/provider-cloudflare-deployment";

test("trusted provider root takes precedence over a PR-controlled application dependency", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "trusted-provider-"));
  const applicationDirectory = path.join(root, "application");
  const trustedProviderRoot = path.join(root, "trusted-provider");
  const untrustedProviderRoot = path.join(applicationDirectory, "node_modules", "@creator-workspace", "provider-cloudflare-deployment");
  try {
    await mkdir(applicationDirectory, { recursive: true });
    await mkdir(trustedProviderRoot, { recursive: true });
    await mkdir(untrustedProviderRoot, { recursive: true });
    await writeFile(path.join(applicationDirectory, "package.json"), JSON.stringify({ name: "test-application" }));
    const metadata = { contractVersion: 1, id: "cloudflare" };
    await writeFile(path.join(trustedProviderRoot, "package.json"), JSON.stringify({
      name: packageName, version: "1.0.0", exports: { ".": "./index.mjs" },
      creatorWorkspaceProvider: metadata, dependencies: { wrangler: "*" }
    }));
    await writeFile(path.join(trustedProviderRoot, "index.mjs"),
      'export function createDeploymentProvider() { return { source: "trusted" }; }');
    await writeFile(path.join(untrustedProviderRoot, "package.json"), JSON.stringify({
      name: packageName, version: "1.0.0", exports: { ".": "./index.mjs" },
      creatorWorkspaceProvider: metadata, dependencies: {}
    }));
    await writeFile(path.join(untrustedProviderRoot, "index.mjs"),
      'export function createDeploymentProvider() { return { source: "untrusted" }; }');
    const provider = await loadDeploymentProvider({
      applicationDirectory, providerPackage: packageName, providerRoot: trustedProviderRoot,
      installDependencies: async () => { throw new Error("Trusted provider dependencies must be installed before deployment."); },
      skipDependencyInstall: true
    });
    assert.deepEqual(provider, { source: "trusted" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
