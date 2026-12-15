import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { build as esbuild } from "esbuild";
import { requireAbsolutePaths, requireProjectConfig } from "./config.mjs";
import { validateArtifactTree } from "./artifact-validation.mjs";

const within = (parent, candidate) => {
  const relative = path.relative(parent, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
};

export function assertSafeOutputDirectory(outputDir, workspaceRoot, protectedPaths, projectId) {
  const output = path.resolve(outputDir);
  const workspace = path.resolve(workspaceRoot);
  if (output === path.parse(output).root || output === workspace || !within(workspace, output)) {
    throw new Error("Refusing to delete a filesystem root, workspace root, or path outside the workspace: " + output);
  }
  if (path.basename(output) !== projectId) {
    throw new Error("Worker output directory must be dedicated to the configured project ID: " + projectId);
  }
  for (const protectedPath of protectedPaths) {
    const protectedAbsolute = path.resolve(protectedPath);
    if (within(output, protectedAbsolute) || within(protectedAbsolute, output)) {
      throw new Error("Worker output directory overlaps a protected path: " + protectedAbsolute);
    }
  }
  const workspaceStat = lstatSync(workspace);
  if (!workspaceStat.isDirectory() || workspaceStat.isSymbolicLink()) {
    throw new Error("Workspace workingDirectory must be a real directory.");
  }
  let cursor = output;
  while (true) {
    try {
      const stat = lstatSync(cursor);
      if (stat.isSymbolicLink() || !stat.isDirectory()) {
        throw new Error("Worker output path has a symlink or non-directory ancestor: " + cursor);
      }
      break;
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      const parent = path.dirname(cursor);
      if (parent === cursor) throw new Error("Worker output path has no existing safe ancestor.");
      cursor = parent;
    }
  }
  return output;
}

export async function buildWorkerArtifact(input) {
  const c = requireProjectConfig(input, ["preview", "production"]);
  if (!Array.isArray(c.protectedPaths) || c.protectedPaths.length === 0) {
    throw new Error("Build config must provide explicit protectedPaths.");
  }
  requireAbsolutePaths(c, [
    "projectArtifactDir", "projectSourceDir", "workerEntryPoint",
    "workingDirectory", "outputDir"
  ]);
  for (const protectedPath of c.protectedPaths) {
    if (typeof protectedPath !== "string" || !path.isAbsolute(protectedPath)) {
      throw new Error("Every protectedPaths entry must be an absolute path.");
    }
  }

  // Reject the entire source tree before reading any artifact file or touching output.
  validateArtifactTree(c.projectArtifactDir);

  const sourceDirectory = lstatSync(c.projectSourceDir);
  if (!sourceDirectory.isDirectory() || sourceDirectory.isSymbolicLink()) {
    throw new Error("Project source directory must be a real directory.");
  }
  const workerEntry = lstatSync(c.workerEntryPoint);
  if (!workerEntry.isFile() || workerEntry.isSymbolicLink()) {
    throw new Error("Worker entrypoint must be a regular file.");
  }
  const manifestFile = path.join(c.projectArtifactDir, "project.json");
  if (!existsSync(manifestFile) || !existsSync(path.join(c.projectArtifactDir, "index.html"))) {
    throw new Error("Project build artifact is incomplete: " + c.projectId);
  }
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  if (manifest.id !== c.projectId) throw new Error("Project artifact identity mismatch.");
  for (const file of ["wrangler.jsonc", "wrangler.preview.jsonc"]) {
    const configPath = path.join(c.projectSourceDir, file);
    if (!existsSync(configPath)) throw new Error("Project-owned Worker config missing: " + file);
    const stat = lstatSync(configPath);
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error("Project-owned Worker config must be a regular file: " + file);
  }

  const output = assertSafeOutputDirectory(c.outputDir, c.workingDirectory, [
    ...c.protectedPaths, c.projectArtifactDir, c.projectSourceDir, c.workerEntryPoint
  ], c.projectId);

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
