import path from "node:path";
import { lstat, mkdir, realpath } from "node:fs/promises";

export function isWithinPath(target, boundary) {
  const relative = path.relative(boundary, target);
  return relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative));
}

export async function ensureSafeDirectory(directory, boundary) {
  const lexicalBoundary = path.resolve(boundary);
  const canonicalBoundary = await realpath(lexicalBoundary);
  const requested = path.resolve(directory);
  const lexicalRelative = path.relative(lexicalBoundary, requested);
  const canonicalRelative = path.relative(canonicalBoundary, requested);
  const relative = isWithinPath(requested, lexicalBoundary)
    ? lexicalRelative
    : isWithinPath(requested, canonicalBoundary)
      ? canonicalRelative
      : null;

  if (relative === null) {
    throw new Error("Directory path escaped its allowed root: " + requested);
  }
  if (!relative) return canonicalBoundary;

  let current = canonicalBoundary;
  for (const segment of relative.split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    let stat;
    try { stat = await lstat(current); }
    catch (error) {
      if (error?.code !== "ENOENT") throw error;
      await mkdir(current);
      stat = await lstat(current);
    }
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error("Directory path contains a non-directory or symbolic-link ancestor: " + current);
    }
    const canonical = await realpath(current);
    if (!isWithinPath(canonical, canonicalBoundary)) {
      throw new Error("Directory path escaped its allowed root: " + current);
    }
    current = canonical;
  }
  return current;
}
