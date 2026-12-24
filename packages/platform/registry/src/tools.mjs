import path from "node:path";
import { lstat, readFile, readdir } from "node:fs/promises";

const TOOL_ID = /^[a-z][a-z0-9-]{0,62}$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;

async function realDirectory(directory) {
  try {
    const stat = await lstat(directory);
    if (stat.isSymbolicLink()) throw new Error("Tool discovery does not follow symbolic links: " + directory);
    return stat.isDirectory();
  } catch (error) {
    if (error?.code === "ENOENT") return false;
    throw error;
  }
}

function scriptName(value, manifest, context, optional = false) {
  if (optional && value === undefined) return undefined;
  if (typeof value !== "string" || !manifest.scripts?.[value]) {
    throw new Error(context + " must name an existing package script.");
  }
  return value;
}

function scriptList(value, manifest, context) {
  if (!Array.isArray(value) || !value.length) throw new Error(context + " must be a non-empty script list.");
  return value.map((item, index) => scriptName(item, manifest, context + "[" + index + "]"));
}

function environmentNames(value, context) {
  if (!Array.isArray(value) || value.some(item => typeof item !== "string" || !ENV_NAME.test(item)) ||
      new Set(value).size !== value.length) {
    throw new Error(context + " must be a unique array of environment variable names.");
  }
  return [...value];
}

function validateToolContract(manifest, relative) {
  const contract = manifest.creatorWorkspaceTool;
  if (!contract || typeof contract !== "object" || Array.isArray(contract) ||
      contract.contractVersion !== 1 || typeof contract.id !== "string" || !TOOL_ID.test(contract.id) ||
      typeof contract.name !== "string" || !contract.name.trim()) {
    throw new Error(relative + ": invalid creatorWorkspaceTool contract.");
  }
  const setupScript = scriptName(contract.setupScript, manifest, relative + " creatorWorkspaceTool.setupScript", true);
  const deployment = contract.deployment;
  if (!deployment || typeof deployment !== "object" || Array.isArray(deployment) ||
      !Array.isArray(deployment.profiles) || !deployment.profiles.length ||
      deployment.profiles.some(profile => typeof profile !== "string" || !/^[a-z][a-z0-9-]*$/.test(profile)) ||
      new Set(deployment.profiles).size !== deployment.profiles.length) {
    throw new Error(relative + ": creatorWorkspaceTool.deployment requires unique named profiles.");
  }
  const prepareScripts = scriptList(deployment.prepareScripts, manifest, relative + " deployment.prepareScripts");
  const deployScript = scriptName(deployment.deployScript, manifest, relative + " deployment.deployScript");
  const verifyScript = scriptName(deployment.verifyScript, manifest, relative + " deployment.verifyScript", true);
  const deployEnvironment = environmentNames(deployment.environment || [], relative + " deployment.environment");
  let cleanup;
  if (contract.cleanup !== undefined) {
    if (!contract.cleanup || typeof contract.cleanup !== "object" || Array.isArray(contract.cleanup)) {
      throw new Error(relative + ": creatorWorkspaceTool.cleanup must be an object.");
    }
    cleanup = {
      script: scriptName(contract.cleanup.script, manifest, relative + " cleanup.script"),
      environment: environmentNames(contract.cleanup.environment || [], relative + " cleanup.environment")
    };
  }
  return Object.freeze({
    contractVersion: 1,
    id: contract.id,
    name: contract.name.trim(),
    setupScript,
    deployment: Object.freeze({
      profiles: Object.freeze([...deployment.profiles]),
      prepareScripts: Object.freeze(prepareScripts),
      deployScript,
      verifyScript,
      environment: Object.freeze(deployEnvironment)
    }),
    cleanup: cleanup ? Object.freeze(cleanup) : null
  });
}

/** Discover explicitly registered developer tools; tools are not contract-v2 applications. */
export async function discoverTools({ workspaceRoot = process.cwd(), toolsRoot = "packages/tools" } = {}) {
  const root = path.resolve(workspaceRoot);
  const directory = path.resolve(root, toolsRoot);
  const relativeRoot = path.relative(root, directory);
  if (relativeRoot === ".." || relativeRoot.startsWith(".." + path.sep) || path.isAbsolute(relativeRoot)) {
    throw new Error("Tool discovery root must remain inside the workspace.");
  }
  if (!await realDirectory(directory)) return Object.freeze([]);
  const entries = (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name));
  const tools = [];
  const ids = new Map();
  for (const entry of entries) {
    if (entry.isSymbolicLink()) throw new Error("Tool discovery does not follow symbolic links: " + path.join(directory, entry.name));
    if (!entry.isDirectory()) continue;
    const toolRoot = path.join(directory, entry.name);
    const manifestPath = path.join(toolRoot, "package.json");
    let stat;
    try { stat = await lstat(manifestPath); }
    catch (error) { if (error?.code === "ENOENT") continue; throw error; }
    if (stat.isSymbolicLink() || !stat.isFile()) throw new Error("Tool package.json must be a regular file: " + manifestPath);
    let manifest;
    try { manifest = JSON.parse(await readFile(manifestPath, "utf8")); }
    catch (error) { throw new Error(path.relative(root, toolRoot) + ": invalid package.json: " + error.message); }
    if (!manifest.creatorWorkspaceTool) continue;
    if (typeof manifest.name !== "string" || !manifest.name.trim()) {
      throw new Error(path.relative(root, toolRoot) + ": tool package must declare a package name.");
    }
    const contract = validateToolContract(manifest, path.relative(root, toolRoot));
    const previous = ids.get(contract.id);
    if (previous) throw new Error("Duplicate tool ID discovered: " + contract.id);
    const record = Object.freeze({
      root: toolRoot,
      relative: path.relative(root, toolRoot).split(path.sep).join("/"),
      manifest,
      id: manifest.name,
      tool: Object.freeze({ id: contract.id, name: contract.name, version: manifest.version || null }),
      contract
    });
    ids.set(contract.id, record);
    tools.push(record);
  }
  return Object.freeze(tools.sort((a, b) => a.tool.id.localeCompare(b.tool.id)));
}

/** Resolve a registered tool by its stable ID or package name. */
export async function resolveTool({ workspaceRoot = process.cwd(), selector, tools } = {}) {
  if (typeof selector !== "string" || !selector.trim()) throw new Error("Tool selection requires --tool <id>.");
  const available = tools || await discoverTools({ workspaceRoot });
  const match = available.find(item => item.tool.id === selector || item.id === selector);
  if (!match) throw new Error("No Creator Workspace tool matches --tool " + selector + ".");
  return match;
}
