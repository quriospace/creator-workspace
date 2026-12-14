import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export function workspaceRoot() {
  const root = path.resolve(packageRoot, "../..");
  const manifest = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  if (manifest.name !== "creator-workspace-kit" || !existsSync(path.join(root, "projects/index.json"))) {
    throw new Error("Platform deployment commands must run from a Creator Workspace checkout.");
  }
  return root;
}
export function projectContext() {
  const root = workspaceRoot();
  const cwd = path.resolve(process.cwd());
  const projectsRoot = path.join(root, "projects") + path.sep;
  if (!cwd.startsWith(projectsRoot)) throw new Error("Run this command from a registered project directory.");
  const id = path.basename(cwd);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error("Invalid project directory.");
  const manifest = JSON.parse(readFileSync(path.join(cwd, "project.json"), "utf8"));
  if (manifest.id !== id) throw new Error("Project directory and manifest identity do not match.");
  return { root, id, projectDir: cwd, manifest };
}
export function runNodeScript(root, script, args = []) {
  execFileSync(process.execPath, [path.join(root, script), ...args], { cwd: root, stdio: "inherit" });
}
