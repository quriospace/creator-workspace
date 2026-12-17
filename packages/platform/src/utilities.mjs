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

export async function inspectArtifact(directory) {
  const root = path.resolve(directory);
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
