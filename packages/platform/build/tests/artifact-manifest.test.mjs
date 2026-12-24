import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { inspectArtifact, inspectSourceDirectory, writeArtifactManifest, verifyArtifactManifest } from "../src/build.mjs";

test("build manifest binds application, source revision, artifact and deployment source hashes", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "cw-artifact-manifest-"));
  try {
    await mkdir(path.join(root, "dist"));
    await mkdir(path.join(root, "worker"));
    await writeFile(path.join(root, "dist/index.html"), "<h1>safe</h1>");
    await writeFile(path.join(root, "worker/index.mjs"), "export default {};");
    const app = { root, application: { id: "example", name: "@example/app", version: "1.0.0" } };
    const artifact = await inspectArtifact(path.join(root, "dist"), { applicationRoot: root, entry: "index.html" });
    const source = await inspectSourceDirectory(path.join(root, "worker"), { applicationRoot: root });
    assert.deepEqual(source.files, ["worker/index.mjs"]);
    await writeArtifactManifest(app, artifact, [source], "abc123");
    const manifest = JSON.parse(await readFile(path.join(root, ".creator-workspace/artifact.json"), "utf8"));
    assert.equal(manifest.sourceCommit, "abc123");
    await assert.rejects(readFile(path.join(root, ".creator-workspace-artifact.json"), "utf8"), { code: "ENOENT" });
    const verified = await verifyArtifactManifest(root, { application: app.application, sourceCommit: "abc123", artifactEntry: "index.html", sourceDirectories: ["worker"] });
    assert.equal(verified.application.id, "example");
    assert.equal(verified.sourceDirectories[0].directory, "worker");
    await writeFile(path.join(root, "dist/index.html"), "<h1>tampered</h1>");
    await assert.rejects(() => verifyArtifactManifest(root, { application: app.application, sourceCommit: "abc123", artifactEntry: "index.html", sourceDirectories: ["worker"] }), /files or hashes differ/);
  } finally { await rm(root, { recursive: true, force: true }); }
});
