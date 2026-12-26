import path from "node:path";
import { lstat, readFile, realpath } from "node:fs/promises";
import { readWorkspaceManifest } from "@creator-workspace/platform-contracts";

function isWithin(directory, boundary) {
  const relative = path.relative(boundary, directory);
  return relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative));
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
    } else {
      current = path.join(current, segment);
    }
    if (boundaryRoot && !isWithin(current, boundaryRoot)) {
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

async function inspectPathComponents(directory, { allowMissing = false } = {}) {
  const absolute = path.resolve(directory);
  const parsed = path.parse(absolute);
  let current = parsed.root;
  const segments = absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
  let missing = false;
  for (const segment of segments) {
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

/**
 * Interpret workspace registrations and produce a checkout plan. The caller may
 * materialize only entries marked "checkout"; all graph policy stays here.
 */
export async function planWorkspaceMaterialization({
  workspaceRoot = process.cwd(),
  boundary,
  trustedWorkspaceRoots = []
} = {}) {
  const requestedRoot = path.resolve(workspaceRoot);
  const primaryRoot = await realpath(requestedRoot);
  await inspectPathComponents(primaryRoot);
  const boundaryRoot = boundary ? await realpath(path.resolve(boundary)) : null;
  if (boundaryRoot && !isWithin(primaryRoot, boundaryRoot)) {
    throw new Error("Primary workspace must remain inside the workspace boundary.");
  }
  const trusted = new Set();
  const allTrusted = [...trustedWorkspaceRoots, ...(process.env.CW_TRUSTED_WORKSPACE_ROOTS ? JSON.parse(process.env.CW_TRUSTED_WORKSPACE_ROOTS) : [])];
  for (const item of allTrusted) {
    const canonical = await realpath(item);
    const info = await inspectPathComponents(canonical);
    if (!info.exists) throw new Error("Trusted workspace root must already exist: " + item);
    if (boundaryRoot && !isWithin(canonical, boundaryRoot)) throw new Error("Trusted workspace root escaped the workspace boundary.");
    trusted.add(canonical);
  }

  const pending = [primaryRoot];
  const visited = new Set();
  const targets = new Map();
  let platformRoot = null;

  while (pending.length) {
    const declaringRoot = pending.shift();
    const declaringInfo = await inspectPathComponents(declaringRoot);
    if (!declaringInfo.exists) throw new Error("Workspace must already exist: " + declaringRoot);
    const canonicalRoot = await realpath(declaringRoot);
    if (boundaryRoot && !isWithin(canonicalRoot, boundaryRoot)) {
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

      const targetInfo = inspected;
      let action = "existing";
      if (descriptor && !targetInfo.exists) action = "checkout";
      else if (descriptor && trusted.has(await realpath(target))) action = "existing";
      else if (descriptor) throw new Error("Remote workspace target already exists; refusing to trust pre-existing contents: " + target);
      else if (!targetInfo.exists) throw new Error("Local workspace must already exist: " + target);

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
