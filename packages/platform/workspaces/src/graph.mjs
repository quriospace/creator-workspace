import path from "node:path";
import { lstat, mkdir, readFile, realpath } from "node:fs/promises";
import { readWorkspaceManifest } from "@creator-workspace/platform-contracts";

function validateRoots(value) {
  if (!Array.isArray(value) || !value.every(item =>
    typeof item === "string" && item.trim() &&
    !path.isAbsolute(item) && !path.win32.isAbsolute(item) &&
    !item.split(/[\\/]/).includes("..")
  )) throw new TypeError("applications.roots must be safe relative directory paths.");
  if (new Set(value).size !== value.length) throw new Error("applications.roots must not contain duplicates.");
  return value;
}

export function isWithinPath(target, boundary) {
  const relative = path.relative(boundary, target);
  return relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative));
}

async function inspectPathComponents(directory, { allowMissing = false } = {}) {
  const absolute = path.resolve(directory);
  const parsed = path.parse(absolute);
  let current = parsed.root;
  let missing = false;
  for (const segment of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, segment);
    if (missing) continue;
    let stat;
    try { stat = await lstat(current); }
    catch (error) {
      if (error?.code === "ENOENT" && allowMissing) { missing = true; continue; }
      throw error;
    }
    if (stat.isSymbolicLink()) throw new Error("Workspace path contains a symbolic-link component: " + current);
    if (!stat.isDirectory()) throw new Error("Workspace path component is not a directory: " + current);
  }
  return { absolute, exists: !missing };
}

export async function assertNoSymlinkPathComponents(directory) {
  await inspectPathComponents(directory);
}

export async function inspectWorkspaceReference(baseDirectory, relativePath, { allowMissing = false, boundary } = {}) {
  if (typeof relativePath !== "string" || !relativePath.trim() ||
      path.isAbsolute(relativePath) || path.win32.isAbsolute(relativePath) || path.win32.parse(relativePath).root) {
    throw new TypeError("Workspace reference must be a non-empty relative path.");
  }
  const base = await realpath(baseDirectory);
  const boundaryRoot = boundary ? await realpath(boundary) : null;
  let current = base;
  let missing = false;
  for (const segment of relativePath.split(/[\\/]/)) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (missing) throw new Error("Workspace reference cannot traverse through a missing path component.");
      current = path.dirname(current);
    } else current = path.join(current, segment);
    if (boundaryRoot && !isWithinPath(current, boundaryRoot)) {
      throw new Error("Workspace path must stay under the configured workspace boundary: " + current);
    }
    if (missing) continue;
    let stat;
    try { stat = await lstat(current); }
    catch (error) {
      if (error?.code === "ENOENT" && allowMissing) { missing = true; continue; }
      throw error;
    }
    if (stat.isSymbolicLink()) throw new Error("Workspace path contains a symbolic-link component: " + current);
    if (!stat.isDirectory()) throw new Error("Workspace path component is not a directory: " + current);
  }
  return Object.freeze({ path: current, exists: !missing });
}

/** Create missing directory segments one at a time, validating every existing and new ancestor. */
export async function ensureSafeDirectory(directory, boundary) {
  const canonicalBoundary = await realpath(boundary);
  const requested = path.resolve(directory);
  const relative = path.relative(canonicalBoundary, requested);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) {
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

/** Discover the completed workspace graph. Missing registered workspaces are errors. */
export async function discoverWorkspaceRoots({ workspaceRoot = process.cwd(), boundary, applicationRoots } = {}) {
  const requestedRoot = path.resolve(workspaceRoot);
  const primaryRoot = await realpath(requestedRoot);
  const boundaryRoot = boundary ? await realpath(boundary) : null;
  if (boundaryRoot && !isWithinPath(primaryRoot, boundaryRoot)) {
    throw new Error("Primary workspace must remain inside the workspace boundary.");
  }
  const pending = [primaryRoot], visited = new Set(), workspaces = [];
  while (pending.length) {
    const requested = pending.shift();
    await assertNoSymlinkPathComponents(requested);
    const root = await realpath(requested);
    if (boundaryRoot && !isWithinPath(root, boundaryRoot)) {
      throw new Error("Workspace escaped the configured workspace boundary: " + requested);
    }
    if (visited.has(root)) continue;
    visited.add(root);
    const config = await readWorkspaceManifest(root);
    workspaces.push(Object.freeze({
      root,
      applicationRoots: root === primaryRoot && applicationRoots !== undefined
        ? validateRoots(applicationRoots)
        : config.applications.roots
    }));
    for (const reference of config.workspaces) {
      const relativePath = typeof reference === "string" ? reference : reference.path;
      const inspected = await inspectWorkspaceReference(root, relativePath, { boundary: boundaryRoot || undefined });
      if (!inspected.exists) throw new Error("Additional workspace must be an existing real directory: " + inspected.path);
      pending.push(inspected.path);
    }
  }
  return Object.freeze(workspaces);
}

/** Interpret registrations, reject unsafe/conflicting targets and describe missing remote sources. */
export async function planWorkspaceMaterialization({
  workspaceRoot = process.cwd(),
  boundary,
  trustedWorkspaceRoots = []
} = {}) {
  const primaryRoot = await realpath(path.resolve(workspaceRoot));
  await inspectPathComponents(primaryRoot);
  const boundaryRoot = boundary ? await realpath(path.resolve(boundary)) : null;
  if (boundaryRoot && !isWithinPath(primaryRoot, boundaryRoot)) {
    throw new Error("Primary workspace must remain inside the workspace boundary.");
  }
  const trusted = new Set();
  for (const item of trustedWorkspaceRoots) {
    const canonical = await realpath(item);
    await inspectPathComponents(canonical);
    if (boundaryRoot && !isWithinPath(canonical, boundaryRoot)) {
      throw new Error("Trusted workspace root escaped the workspace boundary.");
    }
    trusted.add(canonical);
  }

  const pending = [primaryRoot], visited = new Set(), targets = new Map();
  let platformRoot = null;
  while (pending.length) {
    const declaringRoot = pending.shift();
    await inspectPathComponents(declaringRoot);
    const canonicalRoot = await realpath(declaringRoot);
    if (boundaryRoot && !isWithinPath(canonicalRoot, boundaryRoot)) {
      throw new Error("Workspace escaped the configured workspace boundary: " + declaringRoot);
    }
    if (visited.has(canonicalRoot)) continue;
    visited.add(canonicalRoot);
    const manifest = JSON.parse(await readFile(path.join(canonicalRoot, "package.json"), "utf8"));
    if (manifest.name === "creator-workspace") platformRoot = canonicalRoot;
    const config = await readWorkspaceManifest(canonicalRoot);

    for (const reference of config.workspaces) {
      const source = typeof reference === "string" ? { path: reference } : reference;
      const inspected = await inspectWorkspaceReference(canonicalRoot, source.path, {
        allowMissing: Boolean(source.repository),
        boundary: boundaryRoot || undefined
      });
      const target = inspected.path;
      const descriptor = source.repository ? JSON.stringify({ repository: source.repository, ref: source.ref }) : null;
      const previous = targets.get(target);
      if (previous) {
        if (previous.descriptor !== descriptor) {
          throw new Error("Workspace path is registered with conflicting repository revisions: " + target);
        }
        if (previous.entry.action === "existing") pending.push(target);
        continue;
      }
      let action = "existing";
      if (descriptor && !inspected.exists) action = "checkout";
      else if (descriptor && trusted.has(await realpath(target))) action = "existing";
      else if (descriptor) {
        throw new Error("Remote workspace target already exists; refusing to trust pre-existing contents: " + target);
      } else if (!inspected.exists) throw new Error("Local workspace must already exist: " + target);

      const entry = Object.freeze({
        path: target,
        action,
        ...(descriptor ? { repository: source.repository, ref: source.ref } : {})
      });
      targets.set(target, { descriptor, entry });
      if (action === "existing") pending.push(target);
    }
  }
  return Object.freeze({
    contractVersion: 1,
    primaryRoot,
    platformRoot,
    workspaces: Object.freeze([...targets.values()].map(item => item.entry))
  });
}
