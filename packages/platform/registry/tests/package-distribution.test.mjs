import assert from "node:assert/strict";
import { access, readFile, readdir, mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { discoverValidationPackages } from "../src/index.mjs";

const root = path.resolve(import.meta.dirname, "../../../..");
const packages = await discoverValidationPackages({ workspaceRoot: root });
const toolPackages = packages.filter(record => Boolean(record.manifest.creatorWorkspaceTool));
const libraries = packages.filter(record => !record.relative.startsWith("packages/apps/") && !record.manifest.creatorWorkspaceTool);
const cliPackage = libraries.find(record => record.id === "@creator-workspace/platform-cli");
const reusableLibraries = libraries.filter(record => record !== cliPackage);
const byName = new Map(packages.map(record => [record.id, record]));
const rootManifest = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));

function readSinglePackArtifact(stdout, label) {
  const parsed = JSON.parse(stdout);
  let artifacts;
  if (Array.isArray(parsed)) {
    artifacts = parsed;
  } else if (parsed && typeof parsed === "object" && typeof parsed.name === "string") {
    artifacts = [parsed];
  } else if (parsed && typeof parsed === "object") {
    const entries = Object.entries(parsed);
    assert.equal(entries.length, 1, label);
    const [[packageName, artifact]] = entries;
    assert.equal(artifact?.name, packageName, label + ": npm pack result key must match the package name.");
    artifacts = [artifact];
  } else {
    assert.fail(label + ": npm pack --json must return an artifact object or a single-entry package map.");
  }
  assert.equal(artifacts.length, 1, label);
  assert.equal(typeof artifacts[0]?.name, "string", label + ": pack result must include a package name.");
  return artifacts[0];
}

test("npm pack JSON output supports array, direct-object, and npm 12 package-map shapes", () => {
  const artifact = {
    name: "@creator-workspace/capability-ai",
    filename: "creator-workspace-capability-ai-1.0.0.tgz",
    files: []
  };
  assert.deepEqual(readSinglePackArtifact(JSON.stringify([artifact]), "array"), artifact);
  assert.deepEqual(readSinglePackArtifact(JSON.stringify(artifact), "object"), artifact);
  assert.deepEqual(readSinglePackArtifact(JSON.stringify({ [artifact.name]: artifact }), "package map"), artifact);
});

test("root npm workspaces include every package category", () => {
  assert.ok(rootManifest.workspaces.includes("packages/*"));
  assert.ok(rootManifest.workspaces.includes("packages/*/*"));
  assert.ok(rootManifest.workspaces.includes("!packages/tools/browser-mcp"));
  assert.ok(toolPackages.some(record => record.manifest.creatorWorkspaceTool.id === "browser-mcp"));
  assert.ok(libraries.length >= 18);
});

test("registered developer tools are separate from reusable library package exports", () => {
  assert.ok(toolPackages.length > 0);
  for (const record of toolPackages) {
    assert.equal(record.manifest.creatorWorkspaceTool.contractVersion, 1, record.relative);
    assert.equal(record.manifest.exports?.["."], undefined, record.relative);
  }
});

test("every reusable library has the standard public entry point and package documentation", async () => {
  for (const record of reusableLibraries) {
    const manifest = record.manifest;
    assert.equal(manifest.type, "module", record.relative);
    assert.equal(manifest.exports?.["."], "./src/index.mjs", record.relative);
    assert.equal(manifest.exports?.["./package.json"], "./package.json", record.relative);
    await access(path.join(record.dir, "src/index.mjs"));
    await access(path.join(record.dir, "README.md"));
    for (const [subpath, target] of Object.entries(manifest.exports)) {
      if (typeof target !== "string") throw new Error(record.relative + ": export " + subpath + " must have an explicit string target.");
      await access(path.resolve(record.dir, target));
    }
    assert.equal(manifest.types, undefined, record.relative);
  }
});

test("internal dependencies use package names and semver instead of repository-relative file paths", () => {
  for (const record of packages) {
    for (const field of ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"]) {
      for (const [name, specifier] of Object.entries(record.manifest[field] || {})) {
        if (!byName.has(name)) continue;
        assert.equal(typeof specifier, "string", record.relative + " -> " + name);
        assert.ok(!specifier.startsWith("file:"), record.relative + " -> " + name + " uses a file dependency.");
        assert.ok(/^(\^|~|[0-9])/.test(specifier), record.relative + " -> " + name + " must declare a semver range.");
      }
    }
  }
});

test("application packages do not require monorepo postinstall bootstrapping", () => {
  for (const record of packages.filter(item => item.relative.startsWith("packages/apps/"))) {
    assert.equal(record.manifest.scripts?.postinstall, undefined, record.relative);
  }
});

test("capability and provider metadata follow their package contracts", () => {
  const capabilities = packages.filter(item => item.relative.startsWith("packages/capabilities/"));
  for (const record of capabilities) {
    assert.equal(record.manifest.creatorWorkspaceCapability?.id, record.id.slice("@creator-workspace/capability-".length), record.relative);
    assert.equal(record.manifest.creatorWorkspaceIdentity, undefined, record.relative);
    assert.equal(record.manifest.exports["./worker"], undefined, record.relative);
  }
  const identity = capabilities.find(item => item.id === "@creator-workspace/capability-identity");
  assert.ok(identity);
  assert.deepEqual(Object.keys(identity.manifest.exports).sort(), [".", "./package.json"]);
  for (const record of packages.filter(item => item.relative.startsWith("packages/providers/"))) {
    assert.ok(record.manifest.creatorWorkspaceProvider?.id, record.relative);
  }
  const supabaseIdentity = packages.find(item => item.id === "@creator-workspace/provider-supabase-identity");
  assert.equal(supabaseIdentity.manifest.exports["./worker"], "./src/worker.mjs");
});

test("Node-based platform and operation-provider packages declare a supported Node engine", () => {
  const nodePackages = packages.filter(record =>
    record.relative.startsWith("packages/platform/") ||
    record.relative === "packages/providers/cloudflare-deployment" ||
    record.relative === "packages/providers/supabase-migrations"
  );
  for (const record of nodePackages) assert.equal(record.manifest.engines?.node, ">=22.0.0", record.relative);
});

test("public library roots resolve and all library packages can be packed", async () => {
  for (const record of libraries) {
    if (record === cliPackage) {
      assert.equal(record.manifest.exports?.["."], undefined);
      assert.equal(record.manifest.bin?.cw, "./bin/cw.mjs");
      await access(path.join(record.dir, "bin/cw.mjs"));
    } else {
      const imported = await import(record.id);
      assert.ok(imported && typeof imported === "object", record.id);
      for (const subpath of Object.keys(record.manifest.exports).filter(item => item.startsWith("./") && item !== "./package.json")) {
        const subpathImport = await import(record.id + subpath.slice(1));
        assert.ok(subpathImport && typeof subpathImport === "object", record.id + subpath);
      }
    }
    const packed = spawnSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
      cwd: record.dir,
      encoding: "utf8",
      timeout: 120000
    });
    assert.equal(packed.error, undefined, record.id + ": " + packed.error?.message);
    assert.equal(packed.status, 0, record.id + ": " + packed.stderr);
    const artifact = readSinglePackArtifact(packed.stdout, record.id);
    assert.equal(artifact.name, record.id);
    if (record === cliPackage) assert.ok(artifact.files.some(file => file.path === "bin/cw.mjs"), record.id);
    else assert.ok(artifact.files.some(file => file.path === "src/index.mjs"), record.id);
    assert.ok(artifact.files.some(file => file.path === "README.md"), record.id);
  }
});

test("dependency-free libraries install from packed artifacts in a clean consumer directory", async () => {
  const leaves = libraries.filter(record =>
    !["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"].some(field =>
      Object.keys(record.manifest[field] || {}).length
    )
  );
  assert.ok(leaves.length >= 6, "expected several dependency-free extraction fixtures");
  for (const record of leaves) {
    const temporary = await mkdtemp(path.join(os.tmpdir(), "cw-package-extract-"));
    const packDirectory = path.join(temporary, "packs");
    const consumerDirectory = path.join(temporary, "consumer");
    try {
      await mkdir(packDirectory);
      await mkdir(consumerDirectory);
      await writeFile(path.join(consumerDirectory, "package.json"), JSON.stringify({ private: true, type: "module" }));
      const packed = spawnSync("npm", ["pack", "--json", "--ignore-scripts", "--pack-destination", packDirectory], {
        cwd: record.dir, encoding: "utf8", timeout: 120000
      });
      assert.equal(packed.status, 0, record.id + ": " + packed.stderr);
      const artifact = readSinglePackArtifact(packed.stdout, record.id);
      assert.equal(typeof artifact.filename, "string", record.id + " pack result must include a filename.");
      const installed = spawnSync("npm", ["install", "--prefix", consumerDirectory, "--offline", "--ignore-scripts", "--no-audit", "--no-fund", path.join(packDirectory, artifact.filename)], {
        cwd: consumerDirectory, encoding: "utf8", timeout: 120000
      });
      assert.equal(installed.status, 0, record.id + ": " + installed.stderr);
      const imported = spawnSync("node", ["--input-type=module", "-e", "await import(" + JSON.stringify(record.id) + ")"], {
        cwd: consumerDirectory, encoding: "utf8", timeout: 30000
      });
      assert.equal(imported.status, 0, record.id + ": " + imported.stderr);
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
  }
});

test("the package tree contains no TypeScript declaration surfaces", async () => {
  async function declarations(directory) {
    const found = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules") continue;
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) found.push(...await declarations(file));
      else if (/\.d\.(?:ts|mts|cts)$/.test(entry.name)) found.push(file);
    }
    return found;
  }
  assert.deepEqual(await declarations(path.join(root, "packages")), []);
});
