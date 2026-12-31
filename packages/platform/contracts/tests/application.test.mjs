import assert from "node:assert/strict";
import { mkdtemp, mkdir, symlink, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  createArtifactDescriptor, createOperationContext, createOperationRequest, createOperationResult,
  readApplicationManifest, resolveProfile, resolveWithin, validateApplicationManifest,
  validateArtifactDescriptor, validateDeploymentProvider, validateMigrationProvider,
  validateOperationContext, validateOperationResult
} from "../src/index.mjs";

const app = {
  name: "@example/app", version: "1.0.0", devDependencies: { "@example/provider": "1.0.0" },
  creatorWorkspaceApp: {
    contractVersion: 2, id: "example", artifact: { directory: "dist", entry: "index.html" },
    build: { command: "npm", args: ["run", "build"] },
    tests: { local: [{ name: "unit", command: "npm", args: ["test"] }], live: { preview: "./tests/live.mjs", production: "./tests/live.mjs" } },
    deployment: { provider: "@example/provider", profiles: { preview: { configFile: "./preview.jsonc", runtimeBindings: { variables: [], secrets: [] } }, production: { configFile: "./wrangler.jsonc", runtimeBindings: { variables: [], secrets: [] } } } }
  }
};
test("validates v2 application declarations and explicit profiles", () => {
  const contract = validateApplicationManifest(app);
  assert.equal(contract.id, "example");
  assert.equal(resolveProfile(contract, "preview").config.configFile, "./preview.jsonc");
  assert.throws(() => resolveProfile(contract, "staging"), /explicit preview or production/);
});
test("rejects missing profiles, duplicate bindings and build credentials", () => {
  const missing = structuredClone(app); delete missing.creatorWorkspaceApp.deployment.profiles.production;
  assert.throws(() => validateApplicationManifest(missing), /production/);
  const duplicate = structuredClone(app); duplicate.creatorWorkspaceApp.deployment.profiles.preview.runtimeBindings.secrets = ["TOKEN", "TOKEN"];
  assert.throws(() => validateApplicationManifest(duplicate), /unique uppercase/);
  const secret = structuredClone(app); secret.creatorWorkspaceApp.build.environment = ["CLOUDFLARE_API_TOKEN"];
  assert.throws(() => validateApplicationManifest(secret), /must not include secret/);
});
test("operation context and results conform to shared platform contracts", () => {
  const context = createOperationContext({ operation: "deploy", application: { id: "example" }, profile: "preview", sourceCommit: "abc123" });
  assert.equal(validateOperationContext(context).profile, "preview");
  const result = createOperationResult({ operation: "deploy", application: { id: "example" }, profile: "preview", status: "success", startedAt: "2026-01-01T00:00:00.000Z", data: { url: "https://example.test" } });
  assert.ok(result.operationId);
  assert.equal(validateOperationResult(result).applicationId, "example");
});
test("artifact descriptors require an absolute root and contained files", () => {
  const artifact = createArtifactDescriptor({ directory: "/tmp/app/dist", entry: "index.html", files: ["index.html", "assets/app.js"] });
  assert.equal(validateArtifactDescriptor(artifact).entry, "index.html");
  assert.throws(() => validateArtifactDescriptor({ directory: "/tmp/app/dist", entry: "../outside", files: ["../outside"] }), /canonical relative/);
});
test("provider interfaces fail closed on missing required methods", () => {
  assert.throws(() => validateDeploymentProvider({}), /deploy/);
  assert.throws(() => validateMigrationProvider({ plan() {} }), /withLock/);
});
test("path containment rejects traversal and symlinked path components", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-contract-root-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-contract-outside-"));
  try {
    await mkdir(path.join(outside, "nested"));
    await symlink(outside, path.join(root, "linked"), "dir");
    assert.throws(() => resolveWithin(root, "../outside"), /path traversal/);
    assert.throws(() => resolveWithin(root, "linked/nested/file.mjs"), /symbolic links/);
    const rootLink = path.join(root, "root-link");
    await symlink(root, rootLink, "dir");
    assert.throws(() => resolveWithin(rootLink, "file.mjs"), /real directory/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("manifest-declared artifact, test, config, source and migration paths reject symlinks", async () => {
  const cases = [
    ["dist", "dir"], ["dist/index.html", "file"], ["tests/live.mjs", "file"],
    ["preview.jsonc", "file"], ["wrangler.jsonc", "file"], ["worker", "dir"],
    ["database/migrations", "dir"]
  ];
  for (const [targetPath, kind] of cases) {
    const root = await mkdtemp(path.join(os.tmpdir(), "cw-manifest-path-"));
    const outside = await mkdtemp(path.join(os.tmpdir(), "cw-manifest-outside-"));
    try {
      await mkdir(path.join(root, "dist"), { recursive: true });
      await mkdir(path.join(root, "tests"), { recursive: true });
      await mkdir(path.join(root, "worker"), { recursive: true });
      await mkdir(path.join(root, "database/migrations"), { recursive: true });
      for (const file of ["dist/index.html", "tests/live.mjs", "preview.jsonc", "wrangler.jsonc", "worker/index.mjs", "database/migrations/001_initial.sql"]) await writeFile(path.join(root, file), "ok");
      const manifest = structuredClone(app);
      manifest.creatorWorkspaceApp.deployment.sourceDirectories = ["worker"];
      manifest.creatorWorkspaceApp.migrations = { provider: "@example/migrations", schema: "fixture", directory: "database/migrations" };
      manifest.devDependencies["@example/migrations"] = "1.0.0";
      await writeFile(path.join(root, "package.json"), JSON.stringify(manifest));
      const link = path.join(root, targetPath);
      await rm(link, { recursive: true, force: true });
      const external = kind === "dir" ? outside : path.join(outside, "external-file");
      if (kind === "file") await writeFile(external, "outside");
      await symlink(external, link, kind);
      await assert.rejects(() => readApplicationManifest(root), /symbolic links/);
    } finally {
      await rm(root, { recursive: true, force: true });
      await rm(outside, { recursive: true, force: true });
    }
  }
});
test("application package.json itself cannot be a symlink", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-manifest-file-"));
  const outside = await mkdtemp(path.join(os.tmpdir(), "cw-manifest-file-outside-"));
  try {
    await writeFile(path.join(outside, "package.json"), JSON.stringify(app));
    await symlink(path.join(outside, "package.json"), path.join(root, "package.json"));
    await assert.rejects(() => readApplicationManifest(root), /symbolic links/);
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  }
});

test("operation requests normalize inputs and require explicit profiles", () => {
  const request = createOperationRequest({ operation: "deploy", applicationDirectory: "/repo/app", artifactDirectory: "/repo/app/dist", profile: "preview" });
  assert.equal(request.profile, "preview");
  assert.throws(() => createOperationRequest({ operation: "deploy", applicationDirectory: "/repo/app", artifactDirectory: "/repo/app/dist" }), /explicit preview or production/);
});

test("runtime provider declarations require installed packages and object configuration", () => {
  const manifest = structuredClone(app);
  manifest.devDependencies["@example/runtime-provider"] = "1.0.0";
  manifest.creatorWorkspaceApp.runtime = { providers: { data: { provider: "@example/runtime-provider", config: { schema: "example" } } } };
  assert.equal(validateApplicationManifest(manifest).runtime.providers.data.provider, "@example/runtime-provider");
  const missing = structuredClone(manifest);
  delete missing.devDependencies["@example/runtime-provider"];
  assert.throws(() => validateApplicationManifest(missing), /Runtime provider package/);
  const invalid = structuredClone(manifest);
  invalid.creatorWorkspaceApp.runtime.providers.data.config = [];
  assert.throws(() => validateApplicationManifest(invalid), /config must be an object/);
});

test("migration declarations support provider-neutral connection configuration", () => {
  const manifest = structuredClone(app);
  manifest.devDependencies["@example/migrations"] = "1.0.0";
  manifest.creatorWorkspaceApp.migrations = { provider: "@example/migrations", directory: "database/migrations", connectionEnv: "APP_DATABASE_URL", config: { dialect: "example" } };
  assert.deepEqual(validateApplicationManifest(manifest).migrations, manifest.creatorWorkspaceApp.migrations);
  const invalid = structuredClone(manifest);
  invalid.creatorWorkspaceApp.migrations.connectionEnv = "lowercase";
  assert.throws(() => validateApplicationManifest(invalid), /connectionEnv/);
  const invalidConfig = structuredClone(manifest);
  invalidConfig.creatorWorkspaceApp.migrations.config = [];
  assert.throws(() => validateApplicationManifest(invalidConfig), /config must be an object/);
});
