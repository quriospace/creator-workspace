import path from "node:path";
import { lstat, readdir } from "node:fs/promises";

export const logger = Object.freeze({
  info(message) { process.stdout.write("[platform] " + message + "\n"); },
  warn(message) { process.stderr.write("[platform] WARNING: " + message + "\n"); },
  error(message) { process.stderr.write("[platform] ERROR: " + message + "\n"); }
});

export function resolveWithin(root, relativePath) {
  const absoluteRoot = path.resolve(root);
  const absolutePath = path.resolve(absoluteRoot, relativePath);
  if (absolutePath !== absoluteRoot && !absolutePath.startsWith(absoluteRoot + path.sep)) {
    throw new Error("Path escapes its application directory: " + relativePath);
  }
  return absolutePath;
}

async function assertArtifactRootIsRealDirectory(directory, applicationRoot) {
  const root = path.resolve(directory);
  const appRoot = path.resolve(applicationRoot);
  const relative = path.relative(appRoot, root);
  if (relative.startsWith(".." + path.sep) || relative === ".." || path.isAbsolute(relative)) {
    throw new Error("Artifact directory escapes its application directory: " + directory);
  }

  const appStat = await lstat(appRoot);
  if (appStat.isSymbolicLink() || !appStat.isDirectory()) {
    throw new Error("Application directory must be a real directory: " + appRoot);
  }

  let current = appRoot;
  const segments = relative ? relative.split(path.sep) : [];
  for (const [index, segment] of segments.entries()) {
    current = path.join(current, segment);
    const stat = await lstat(current);
    if (stat.isSymbolicLink()) {
      throw new Error("Artifact path must not contain symbolic links: " + current);
    }
    if (!stat.isDirectory()) {
      throw new Error("Artifact path component must be a directory: " + current);
    }
    if (index === segments.length - 1 && !stat.isDirectory()) {
      throw new Error("Artifact root must be a directory: " + current);
    }
  }
  if (segments.length === 0 && !appStat.isDirectory()) {
    throw new Error("Artifact root must be a directory: " + root);
  }
}

export async function inspectArtifact(directory, { applicationRoot = path.dirname(path.resolve(directory)) } = {}) {
  const root = path.resolve(directory);
  await assertArtifactRootIsRealDirectory(root, applicationRoot);
  const files = [];
  async function visit(current) {
    for (const name of await readdir(current)) {
      if ([".env", ".dev.vars", ".wrangler", "node_modules", ".git"].includes(name) ||
          name.startsWith(".env.")) {
        throw new Error("Artifact contains a prohibited path: " + path.relative(root, path.join(current, name)));
      }
      const absolute = path.join(current, name);
      const stat = await lstat(absolute);
      if (stat.isSymbolicLink()) throw new Error("Artifact must not contain symbolic links: " + absolute);
      if (stat.isDirectory()) await visit(absolute);
      else if (stat.isFile()) files.push(path.relative(root, absolute).split(path.sep).join("/"));
      else throw new Error("Artifact contains an unsupported filesystem entry: " + absolute);
    }
  }
  await visit(root);
  if (!files.includes("index.html")) throw new Error("Application artifact is missing index.html.");
  return Object.freeze({ directory: root, files: Object.freeze(files) });
}
