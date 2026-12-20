import path from "node:path";
import { lstat, readFile, realpath } from "node:fs/promises";
import { spawnSync } from "node:child_process";

const scriptDirectory = import.meta.dirname;
const repositoryRoot = path.resolve(scriptDirectory, "../../../..");
const applicationDirectory = path.resolve(process.argv[2] || process.env.INIT_CWD || process.cwd());
const relativeApplication = path.relative(repositoryRoot, applicationDirectory);
if (!relativeApplication || relativeApplication === ".." || relativeApplication.startsWith(".." + path.sep) || path.isAbsolute(relativeApplication)) {
  throw new Error("Application directory must be inside the repository.");
}

const installed = new Set();
const ordered = [];

async function visit(directory) {
  const resolved = await realpath(directory);
  const relative = path.relative(repositoryRoot, resolved);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
    throw new Error("Local package dependency escapes the repository: " + directory);
  }
  if (installed.has(resolved)) return;
  installed.add(resolved);
  const stat = await lstat(resolved);
  if (stat.isSymbolicLink() || !stat.isDirectory()) throw new Error("Local package dependency must be a real directory: " + directory);
  const manifest = JSON.parse(await readFile(path.join(resolved, "package.json"), "utf8"));
  const dependencies = { ...manifest.dependencies, ...manifest.devDependencies };
  for (const spec of Object.values(dependencies)) {
    if (typeof spec !== "string" || !spec.startsWith("file:")) continue;
    await visit(path.resolve(resolved, spec.slice(5)));
  }
  if (resolved !== applicationDirectory) ordered.push(resolved);
}

await visit(applicationDirectory);
for (const directory of ordered) {
  const result = spawnSync("npm", [
    "install",
    "--prefix",
    directory,
    "--no-package-lock",
    "--no-audit",
    "--no-fund"
  ], { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
