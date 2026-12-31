import path from "node:path";
import { lstatSync, realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
export const APPLICATION_CONTRACT_VERSION = 2;
const PROFILES = new Set(["preview", "production"]);
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
export function resolveWithin(root, relativePath, label = "path") {
  if (typeof relativePath !== "string" || !relativePath.trim() || relativePath.includes(String.fromCharCode(0)) || path.isAbsolute(relativePath) || path.win32.isAbsolute(relativePath) || path.win32.parse(relativePath).root) throw new TypeError(label + " must be a non-empty relative path.");
  const normalizedPath = relativePath.replaceAll(String.fromCharCode(92), "/");
  if (normalizedPath.split("/").includes("..")) throw new Error(label + " must not contain path traversal.");
  const requestedRoot = path.resolve(root);
  let rootStat;
  try { rootStat = lstatSync(requestedRoot); } catch { throw new Error(label + " root does not exist."); }
  if (rootStat.isSymbolicLink() || !rootStat.isDirectory()) throw new Error(label + " root must be a real directory.");
  const base = realpathSync(requestedRoot);
  const resolved = path.resolve(base, normalizedPath);
  const relative = path.relative(base, resolved);
  if (relative === ".." || relative.startsWith(".." + path.sep) || path.isAbsolute(relative)) throw new Error(label + " escapes its package directory.");
  let current = base;
  for (const segment of relative ? relative.split(path.sep) : []) {
    current = path.join(current, segment);
    let stat;
    try { stat = lstatSync(current); }
    catch (error) { if (error?.code === "ENOENT") break; throw error; }
    if (stat.isSymbolicLink()) throw new Error(label + " must not traverse symbolic links.");
    if (current !== resolved && !stat.isDirectory()) throw new Error(label + " contains a non-directory path component.");
  }
  return resolved;
}
function record(value, label) { if (!value || typeof value !== "object" || Array.isArray(value)) throw new TypeError(label + " must be an object."); return value; }
function command(value, label) {
  record(value, label);
  if (typeof value.command !== "string" || !value.command.trim()) throw new TypeError(label + ".command is required.");
  if (value.args !== undefined && (!Array.isArray(value.args) || !value.args.every(item => typeof item === "string"))) throw new TypeError(label + ".args must be an array of strings.");
}
function names(value, label) {
  if (value === undefined) return;
  if (!Array.isArray(value) || !value.every(name => typeof name === "string" && ENV_NAME.test(name)) || new Set(value).size !== value.length) throw new TypeError(label + " must contain unique uppercase environment variable names.");
}
export function validateApplicationManifest(manifest) {
  if (!manifest || typeof manifest.name !== "string" || !manifest.name || typeof manifest.version !== "string") throw new TypeError("Application package.json must declare name and version.");
  const app = record(manifest.creatorWorkspaceApp, "creatorWorkspaceApp");
  const declaredPackages = new Set([...Object.keys(manifest.dependencies || {}), ...Object.keys(manifest.devDependencies || {})]);
  const requireDeclaredPackage = (name, label) => { if (!declaredPackages.has(name)) throw new Error(label + " package " + name + " must be declared in application dependencies or devDependencies."); };
  if (app.contractVersion !== APPLICATION_CONTRACT_VERSION) throw new Error("Application must implement Creator Workspace contract v2.");
  if (typeof app.id !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(app.id)) throw new TypeError("creatorWorkspaceApp.id must be a lowercase application identifier.");
  record(app.artifact, "creatorWorkspaceApp.artifact");
  if (typeof app.artifact.directory !== "string" || typeof app.artifact.entry !== "string") throw new TypeError("Application artifact directory and entry are required.");
  if (path.isAbsolute(app.artifact.entry) || path.win32.isAbsolute(app.artifact.entry) || path.win32.parse(app.artifact.entry).root || app.artifact.entry.includes(String.fromCharCode(92)) || app.artifact.entry.split("/").some(segment => segment === ".." || segment === "")) throw new TypeError("Application artifact entry must be a canonical relative path.");
  command(app.build, "creatorWorkspaceApp.build");
  names(app.build.environment, "creatorWorkspaceApp.build.environment");
  const forbiddenBuildNames = new Set(["CLOUDFLARE_API_TOKEN","CLOUDFLARE_ACCOUNT_ID","GITHUB_TOKEN","GH_TOKEN","NODE_AUTH_TOKEN","DATA_DATABASE_URL","SUPABASE_SERVICE_ROLE_KEY","IDENTITY_COOKIE_SECRET","TURNSTILE_SECRET_KEY","TURNSTILE_SESSION_SECRET"]);
  for (const name of app.build.environment || []) if (forbiddenBuildNames.has(name)) throw new Error("Build environment must not include secret or deployment credential " + name + ".");
  const tests = record(app.tests, "creatorWorkspaceApp.tests");
  if (!Array.isArray(tests.local)) throw new TypeError("creatorWorkspaceApp.tests.local must be an array.");
  for (const item of tests.local) { if (!item || typeof item.name !== "string") throw new TypeError("Each local test requires a name."); command(item, "local test " + item.name); }
  record(tests.live, "creatorWorkspaceApp.tests.live");
  for (const profile of PROFILES) if (typeof tests.live[profile] !== "string") throw new TypeError("Live tests must declare an entry point for " + profile + ".");
  for (const [profile, entry] of Object.entries(tests.live)) if (!PROFILES.has(profile) || typeof entry !== "string") throw new TypeError("Live tests require supported profile entry points.");
  const deployment = record(app.deployment, "creatorWorkspaceApp.deployment");
  if (typeof deployment.provider !== "string" || !deployment.provider) throw new TypeError("Deployment provider package is required.");
  requireDeclaredPackage(deployment.provider, "Deployment provider");
  const profiles = record(deployment.profiles, "creatorWorkspaceApp.deployment.profiles");
  for (const profile of PROFILES) {
    const config = record(profiles[profile], "deployment profile " + profile);
    if (typeof config.configFile !== "string") throw new TypeError("Deployment profile " + profile + " requires configFile.");
    const bindings = config.runtimeBindings || {};
    record(bindings, "runtimeBindings");
    names(bindings.variables, "runtimeBindings.variables"); names(bindings.secrets, "runtimeBindings.secrets");
    const all = [...(bindings.variables || []), ...(bindings.secrets || [])];
    if (new Set(all).size !== all.length) throw new TypeError("Runtime binding names must be unique across variables and secrets.");
  }
  if (app.runtime !== undefined) {
    const runtime = record(app.runtime, "creatorWorkspaceApp.runtime");
    if (runtime.providers !== undefined) {
      const providers = record(runtime.providers, "creatorWorkspaceApp.runtime.providers");
      for (const [id, declaration] of Object.entries(providers)) {
        if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new TypeError("Runtime provider IDs must be lowercase identifiers.");
        record(declaration, "runtime provider " + id);
        if (typeof declaration.provider !== "string" || !declaration.provider) throw new TypeError("Runtime provider " + id + " requires a package name.");
        requireDeclaredPackage(declaration.provider, "Runtime provider");
        if (declaration.config !== undefined) record(declaration.config, "runtime provider " + id + " config");
      }
    }
  }
  if (app.migrations !== undefined) {
    const migration = record(app.migrations, "creatorWorkspaceApp.migrations");
    if (typeof migration.provider !== "string" || !migration.provider || typeof migration.directory !== "string" || !migration.directory) throw new TypeError("Migration provider and directory are required.");
    if (migration.schema !== undefined && (typeof migration.schema !== "string" || !/^[a-z][a-z0-9_]{0,62}$/.test(migration.schema))) throw new TypeError("Migration schema must be a lowercase database identifier when supplied.");
    if (migration.connectionEnv !== undefined && (typeof migration.connectionEnv !== "string" || !ENV_NAME.test(migration.connectionEnv))) throw new TypeError("Migration connectionEnv must be an uppercase environment variable name.");
    if (migration.config !== undefined) record(migration.config, "creatorWorkspaceApp.migrations.config");
    requireDeclaredPackage(migration.provider, "Migration provider");
  }
  if (deployment.sourceDirectories !== undefined && (!Array.isArray(deployment.sourceDirectories) || !deployment.sourceDirectories.every(item => typeof item === "string" && item.length) || new Set(deployment.sourceDirectories).size !== deployment.sourceDirectories.length)) throw new TypeError("Deployment sourceDirectories must be unique relative paths.");
  if (app.capabilities !== undefined) record(app.capabilities, "creatorWorkspaceApp.capabilities");
  return app;
}
export async function readApplicationManifest(applicationDirectory) {
  const requestedRoot = path.resolve(applicationDirectory);
  const manifestPath = resolveWithin(requestedRoot, "package.json", "Application manifest");
  const root = path.dirname(manifestPath);
  const manifestStat = lstatSync(manifestPath);
  if (manifestStat.isSymbolicLink() || !manifestStat.isFile()) throw new Error("Application manifest must be a regular file.");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8")), contract = validateApplicationManifest(manifest);
  const artifactDirectory = resolveWithin(root, contract.artifact.directory, "Artifact directory");
  const artifactEntry = resolveWithin(root, path.posix.join(contract.artifact.directory, contract.artifact.entry), "Artifact entry");
  for (const entry of Object.values(contract.tests.live)) resolveWithin(root, entry, "Live test entry");
  for (const profile of PROFILES) resolveWithin(root, contract.deployment.profiles[profile].configFile, "Deployment config");
  for (const directory of contract.deployment.sourceDirectories || []) resolveWithin(root, directory, "Deployment source directory");
  if (contract.migrations) resolveWithin(root, contract.migrations.directory, "Migration directory");
  return Object.freeze({ root, manifestPath, manifest, contract, artifactDirectory, artifactEntry, application: Object.freeze({ id: contract.id, name: manifest.name, version: manifest.version }) });
}
export function resolveProfile(contract, profile) {
  if (!PROFILES.has(profile)) throw new Error("An explicit preview or production profile is required.");
  const config = contract.deployment.profiles[profile];
  if (!config) throw new Error("Application does not support the " + profile + " deployment profile.");
  return Object.freeze({ name: profile, config: Object.freeze({ ...config }) });
}
