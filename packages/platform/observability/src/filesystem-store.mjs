import path from "node:path";
import { constants } from "node:fs";
import { lstat, mkdir, open, readFile, realpath } from "node:fs/promises";

function safeSegments(value, label) {
  if (typeof value !== "string" || !value.trim() || path.isAbsolute(value) || path.win32.isAbsolute(value)) {
    throw new TypeError(label + " must be a non-empty relative path.");
  }
  const segments = value.replaceAll("\\", "/").split("/");
  if (segments.some(segment => !segment || segment === "." || segment === "..")) {
    throw new Error(label + " contains an unsafe path segment.");
  }
  return segments;
}

async function ensureDirectory(root, segments) {
  let current = root;
  for (const segment of segments) {
    current = path.join(current, segment);
    try {
      await mkdir(current);
    } catch (error) {
      if (error?.code !== "EEXIST") throw error;
    }
    const stat = await lstat(current);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error("Output directories must not contain symbolic links or non-directory entries.");
    }
  }
  return current;
}

/** Create the default workspace-local output store. Writes are private and reject symlink traversal. */
export async function createFilesystemOutputStore({
  workspaceRoot = process.cwd(),
  outputDirectory = ".output"
} = {}) {
  const workspace = await realpath(path.resolve(workspaceRoot));
  let root;
  if (path.isAbsolute(outputDirectory)) {
    root = path.resolve(outputDirectory);
  } else {
    const segments = safeSegments(outputDirectory, "Output directory");
    root = path.join(workspace, ...segments);
  }
  const relativeRoot = path.relative(workspace, root);
  if (!relativeRoot || relativeRoot === ".." || relativeRoot.startsWith(".." + path.sep) || path.isAbsolute(relativeRoot)) {
    throw new Error("Output directory must be inside the workspace and must not be the workspace root.");
  }
  await ensureDirectory(workspace, relativeRoot.split(path.sep));

  return Object.freeze({
    root,
    async readFile(relativePath) {
      const segments = safeSegments(relativePath, "Output file");
      const filename = segments.pop();
      const directory = await ensureDirectory(root, segments);
      const target = path.join(directory, filename);
      const stat = await lstat(target);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        throw new Error("Output files must not be symbolic links or non-file entries.");
      }
      return readFile(target, "utf8");
    },
    async writeFile(relativePath, content, { append = false } = {}) {
      const segments = safeSegments(relativePath, "Output file");
      const filename = segments.pop();
      const directory = await ensureDirectory(root, segments);
      const target = path.join(directory, filename);
      const flags = constants.O_WRONLY | constants.O_CREAT |
        (append ? constants.O_APPEND : constants.O_TRUNC) |
        (constants.O_NOFOLLOW || 0);
      const handle = await open(target, flags, 0o600);
      try {
        await handle.writeFile(content, typeof content === "string" ? "utf8" : undefined);
      } finally {
        await handle.close();
      }
    }
  });
}
