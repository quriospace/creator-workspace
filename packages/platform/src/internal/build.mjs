import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { build as esbuild } from "esbuild";
import { requireAbsolutePaths, requireProjectConfig } from "./config.mjs";
import { validateArtifactTree } from "./artifact-validation.mjs";

const within = (parent, candidate) => {
  const relative = path.relative(parent, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
};

export function assertSafeOutputDirectory(outputDir, workspaceRoot, protectedPaths) {
  const output = path.resolve(outputDir);
  const workspace = path.resolve(workspaceRoot);
  if (output === path.parse(output).root || output === workspace || within(output, workspace)) {
    throw new Error("Refusing to delete a filesystem root, workspace root, or its ancestor: " + output);
  }
  for (const protectedPath of protectedPaths) {
    const protectedAbsolute = path.resolve(protectedPath);
    if (within(output, protectedAbsolute) || within(protectedAbsolute, output)) {
      throw new Error("Worker output directory overlaps a protected source path: " + protectedAbsolute);
    }
  }
  let cursor = output;
  const missing = [];
  while (!existsSync(cursor)) {
    missing.push(cursor);
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  const existing = lstatSync(cursor);
  if (existing.isSymbolicLink() || !existing.isDirectory()) {
    throw new Error("Worker output path has a symlink or non-directory ancestor: " + cursor);
  }
  for (const segment of missing.reverse()) {
    const parent = path.dirname(segment);
    if (existsSync(segment) && lstatSync(segment).isSymbolicLink()) {
      throw new Error("Worker output path contains a symlink: " + segment);
    }
    if (parent === segment) break;
  }
  if (existsSync(output) && (!lstatSync(output).isDirectory() || lstatSync(output).isSymbolicLink())) {
    throw new Error("Worker output path must be a real directory when it exists.");
  }
  return output;
}

export async function buildWorkerArtifact(input) {
  const c = requireAbsolutePaths(
    requireProjectConfig(input, ["preview", "production"]),
    ["projectArtifactDir", "projectSourceDir", "workerEntryPoint", "workingDirectory", "outputDir"]
  );
  const manifestFile = path.join(c.projectArtifactDir, "project.json");
  if (!existsSync(manifestFile) || !existsSync(path.join(c.projectArtifactDir, "index.html"))) {
    throw new Error("Project build artifact is incomplete: " + c.projectId);
  }
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  if (manifest.id !== c.projectId) throw new Error("Project artifact identity mismatch.");
  for (const file of ["wrangler.jsonc", "wrangler.preview.jsonc"]) {
    if (!existsSync(path.join(c.projectSourceDir, file))) throw new Error("Project-owned Worker config missing: " + file);
    if (!lstatSync(path.join(c.projectSourceDir, file)).isFile()) throw new Error("Project-owned Worker config must be a regular file: " + file);
  }

  // Complete source-tree preflight happens before output deletion or any copy.
  validateArtifactTree(c.projectArtifactDir);
  const output = assertSafeOutputDirectory(c.outputDir, c.workingDirectory, [
    c.projectArtifactDir, c.projectSourceDir, c.workerEntryPoint
  ]);

  rmSync(output, { recursive: true, force: true });
  mkdirSync(path.join(output, "assets"), { recursive: true });
  for (const entry of readdirSync(c.projectArtifactDir)) {
    if (entry !== "server.js") {
      cpSync(path.join(c.projectArtifactDir, entry), path.join(output, "assets", entry), { recursive: true, errorOnExist: true, force: false });
    }
  }
  for (const file of ["wrangler.jsonc", "wrangler.preview.jsonc"]) {
    cpSync(path.join(c.projectSourceDir, file), path.join(output, file));
  }
  const bundle = path.join(output, "_worker.js");
  await esbuild({
    entryPoints: [c.workerEntryPoint], bundle: true, format: "esm",
    platform: "browser", target: "es2022", outfile: bundle,
    absWorkingDir: c.workingDirectory
  });
  if (!existsSync(bundle)) throw new Error("Worker bundle was not produced.");
  console.log("Built " + c.buildType + " Worker artifact for " + c.projectId + ".");
  return { projectId: c.projectId, outputDir: output };
}
