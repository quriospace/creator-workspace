import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { generateRegistry } from "../scripts/generate-runtime-registry.mjs";

function fixture() {
  const root = mkdtempSync(path.join(os.tmpdir(), "kit-registry-"));
  const put = (relative, value) => {
    const file = path.join(root, relative);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
  };
  put("_build/projects/demo/project.json", { schema_version: 1, id: "demo", capabilities: ["feature"], server_entry: "server/index.ts" });
  put("_build/projects/demo/server.js", "export const project = { kind: 'project', id: 'demo', routes: [] };");
  put("_build/projects/static/project.json", { schema_version: 1, id: "static", capabilities: [] });
  for (const [id, dependencies] of [["base", []], ["feature", ["base"]]]) {
    put("capabilities/" + id + "/capability.json", { schema_version: 1, id, version: "1.0.0", summary: id, dependencies, server_entry: "server/index.ts" });
    put("capabilities/" + id + "/server/index.ts", "export const capability = { kind: 'capability', id: '" + id + "' };");
  }
  return root;
}

test("registry composes compiled project artifacts and transitive capabilities", () => {
  const root = fixture();
  try {
    const result = generateRegistry({ root, projectsDir: "_build/projects" });
    assert.deepEqual(result.capabilityIds, ["base", "feature"]);
    assert.deepEqual(result.projectModuleIds, ["demo", "static"]);
    const source = readFileSync(path.join(root, "src/generated/runtime-registry.ts"), "utf8");
    assert.match(source, /dependencies: \["base"\]/);
    assert.match(source, /capabilities: \["feature"\]/);
    assert.match(source, /_build\/projects\/demo\/server.js/);
    assert.match(source, /id:"static"/);
    assert.match(source, /export const projectCatalog =/);
    assert.match(source, /export const buildType = "preview"/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("unknown dependencies and cycles fail", () => {
  const root = fixture();
  try {
    const file = path.join(root, "_build/projects/demo/project.json");
    writeFileSync(file, JSON.stringify({ schema_version: 1, id: "demo", capabilities: ["missing"] }));
    assert.throws(() => generateRegistry({ root, projectsDir: "_build/projects" }), /unknown capability/);
    writeFileSync(file, JSON.stringify({ schema_version: 1, id: "demo", capabilities: ["feature"] }));
    const manifestFile = path.join(root, "capabilities/base/capability.json");
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
    manifest.dependencies = ["feature"];
    writeFileSync(manifestFile, JSON.stringify(manifest));
    assert.throws(() => generateRegistry({ root, projectsDir: "_build/projects" }), /cycle/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("malformed capability manifests and missing compiled project APIs are rejected", () => {
  const root = fixture();
  try {
    const capabilityFile = path.join(root, "capabilities/base/capability.json");
    const capability = JSON.parse(readFileSync(capabilityFile, "utf8"));
    capability.schema_version = 2;
    writeFileSync(capabilityFile, JSON.stringify(capability));
    assert.throws(() => generateRegistry({ root, projectsDir: "_build/projects" }), /Invalid capability manifest/);
    capability.schema_version = 1;
    capability.dependencies = [];
    writeFileSync(capabilityFile, JSON.stringify(capability));
    rmSync(path.join(root, "_build/projects/demo/server.js"));
    assert.throws(() => generateRegistry({ root, projectsDir: "_build/projects" }), /Missing compiled project server artifact/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
