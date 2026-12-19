import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { access, lstat, readFile } from "node:fs/promises";
import { resolveWithin } from "@creator-workspace/platform-contracts";

function bindingNames(value, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(name => typeof name === "string" && /^[A-Z][A-Z0-9_]*$/.test(name)) || new Set(value).size !== value.length) {
    throw new Error("Cloudflare runtimeBindings." + label + " must contain unique environment binding names.");
  }
  return value;
}
function runWrangler(run, nodePath, entry, args, options, { quiet = false } = {}) {
  const result = run(nodePath, [entry, ...args], options);
  if (!quiet && result.stdout) process.stdout.write(result.stdout);
  if (!quiet && result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Cloudflare Wrangler " + args[0] + " failed with exit code " + result.status + ".");
  return quiet ? "" : (result.stdout || "") + "\n" + (result.stderr || "");
}
const FORBIDDEN_BINDINGS = new Set(["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "GITHUB_TOKEN", "GH_TOKEN", "NODE_AUTH_TOKEN"]);

function parseJsonc(source) {
  let output = "", inString = false, escaped = false, lineComment = false, blockComment = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i], next = source[i + 1];
    if (lineComment) { if (char === "\n") { lineComment = false; output += "\n"; } else output += " "; continue; }
    if (blockComment) { if (char === "*" && next === "/") { blockComment = false; output += "  "; i += 1; } else output += char === "\n" ? "\n" : " "; continue; }
    if (inString) {
      output += char;
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') { inString = true; output += char; continue; }
    if (char === "/" && next === "/") { lineComment = true; output += "  "; i += 1; continue; }
    if (char === "/" && next === "*") { blockComment = true; output += "  "; i += 1; continue; }
    output += char;
  }
  if (inString || blockComment) throw new Error("Cloudflare Wrangler config contains an unterminated JSONC token.");
  let normalized = "", quoted = false, escapedValue = false;
  for (let i = 0; i < output.length; i += 1) {
    const char = output[i];
    if (quoted) {
      normalized += char;
      if (escapedValue) escapedValue = false;
      else if (char.charCodeAt(0) === 92) escapedValue = true;
      else if (char === '"') quoted = false;
      continue;
    }
    if (char === '"') { quoted = true; normalized += char; continue; }
    if (char === ",") {
      let next = i + 1;
      while (next < output.length && /\s/.test(output[next])) next += 1;
      if (output[next] === "}" || output[next] === "]") continue;
    }
    normalized += char;
  }
  return JSON.parse(normalized);
}
function isWithin(root, target) {
  const relative = path.relative(root, target);
  return relative === "" || (relative !== ".." && !relative.startsWith(".." + path.sep) && !path.isAbsolute(relative));
}
async function validateWranglerPaths(appRoot, configPath, manifest) {
  const config = parseJsonc(await readFile(configPath, "utf8"));
  const contract = manifest.creatorWorkspace;
  const sourceRoots = (contract.deployment.sourceDirectories || []).map(item => resolveWithin(appRoot, item, "Deployment source directory"));
  for (const root of sourceRoots) if (!(await lstat(root)).isDirectory()) throw new Error("Declared deployment source directory must exist as a real directory.");
  if (config.main !== undefined) {
    if (typeof config.main !== "string") throw new Error("Wrangler main must be a relative application path.");
    const mainPath = resolveWithin(appRoot, config.main, "Wrangler main");
    const stat = await lstat(mainPath);
    if (!stat.isFile()) throw new Error("Wrangler main must be a regular file.");
    if (!sourceRoots.some(root => isWithin(root, mainPath))) throw new Error("Wrangler main must be inside a declared deployment source directory.");
  }
  const expectedAssets = resolveWithin(appRoot, contract.artifact.directory, "Artifact directory");
  if (config.assets?.directory !== undefined) {
    if (typeof config.assets.directory !== "string" || resolveWithin(appRoot, config.assets.directory, "Wrangler assets directory") !== expectedAssets) throw new Error("Wrangler assets directory must match the declared application artifact directory.");
  }
  if (config.site?.bucket !== undefined) {
    if (typeof config.site.bucket !== "string" || resolveWithin(appRoot, config.site.bucket, "Wrangler site bucket") !== expectedAssets) throw new Error("Wrangler site bucket must match the declared application artifact directory.");
  }
  for (const collection of ["wasm_modules", "text_blobs", "data_blobs"]) {
    for (const item of config[collection] || []) {
      if (!item || typeof item.path !== "string") throw new Error("Wrangler " + collection + " entries require a relative path.");
      const file = resolveWithin(appRoot, item.path, "Wrangler " + collection + " path");
      if (!(await lstat(file)).isFile()) throw new Error("Wrangler " + collection + " path must be a regular file.");
    }
  }
  if (config.build?.cwd !== undefined) resolveWithin(appRoot, config.build.cwd, "Wrangler build cwd");
}

export async function createDeploymentProvider({ wranglerEntry, run = spawnSync } = {}) {
  if (!wranglerEntry) {
    const require = createRequire(import.meta.url);
    wranglerEntry = require.resolve("wrangler");
  }
  return Object.freeze({
    async deploy({ applicationDirectory: appRoot, artifactDirectory, deploymentConfig, environment, application, profile, sourceCommit } = {}) {
      const configFile = deploymentConfig?.configFile;
      if (typeof artifactDirectory !== "string" || !artifactDirectory) throw new Error("Cloudflare provider requires the inspected application artifact directory.");
      if (typeof configFile !== "string") throw new Error("Cloudflare provider requires a relative profile configFile.");
      const configPath = resolveWithin(appRoot, configFile, "Cloudflare config");
      const token = environment.CLOUDFLARE_API_TOKEN, accountId = environment.CLOUDFLARE_ACCOUNT_ID;
      if (!token) throw new Error("CLOUDFLARE_API_TOKEN is required for Cloudflare deployment.");
      if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID is required for Cloudflare deployment.");
      const bindings = deploymentConfig.runtimeBindings || {};
      if (!bindings || typeof bindings !== "object" || Array.isArray(bindings) || Object.keys(bindings).some(key => !["variables", "secrets"].includes(key))) throw new Error("Cloudflare runtimeBindings must contain only variables and secrets arrays.");
      const variables = bindingNames(bindings.variables, "variables"), secrets = bindingNames(bindings.secrets, "secrets");
      if ([...variables, ...secrets].some(name => FORBIDDEN_BINDINGS.has(name))) throw new Error("Platform and provider credentials cannot be installed as Worker runtime bindings.");
      if (new Set([...variables, ...secrets]).size !== variables.length + secrets.length) throw new Error("Cloudflare runtime binding names must be unique.");
      const resolvedVariables = variables.map(name => {
        const value = name === "SOURCE_COMMIT" ? (sourceCommit || environment.SOURCE_COMMIT) : environment[name];
        if (typeof value !== "string" || !value) throw new Error("Cloudflare deployment requires runtime variable " + name + ".");
        return [name, value];
      });
      const resolvedSecrets = secrets.map(name => {
        const value = environment[name];
        if (typeof value !== "string" || !value) throw new Error("Cloudflare deployment requires runtime secret " + name + ".");
        return [name, value];
      });
      await access(configPath);
      const applicationManifest = JSON.parse(await readFile(path.join(appRoot, "package.json"), "utf8"));
      if (applicationManifest.creatorWorkspace?.contractVersion !== 2 || applicationManifest.creatorWorkspace?.id !== application.id) throw new Error("Cloudflare provider application manifest identity or contract version mismatch.");
      if (applicationManifest.creatorWorkspace.deployment?.sourceDirectories !== undefined && !Array.isArray(applicationManifest.creatorWorkspace.deployment.sourceDirectories)) throw new Error("Application deployment sourceDirectories must be an array.");
      await validateWranglerPaths(appRoot, configPath, applicationManifest);
      const expectedArtifact = resolveWithin(appRoot, applicationManifest.creatorWorkspace.artifact.directory, "Artifact directory");
      if (expectedArtifact !== path.resolve(artifactDirectory)) throw new Error("Cloudflare assets artifact does not match the application contract.");
      if (!(await lstat(expectedArtifact)).isDirectory()) throw new Error("Cloudflare deployment artifact must be a real directory.");
      const deployEnvironment = { PATH: environment.PATH || process.env.PATH || "", HOME: environment.HOME || process.env.HOME || "", ...(environment.SystemRoot ? { SystemRoot: environment.SystemRoot } : {}), CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: accountId, WRANGLER_SEND_METRICS: "false" };
      const options = { cwd: appRoot, env: deployEnvironment, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] };
      const args = ["deploy", "--config", configPath];
      for (const [name, value] of resolvedVariables) args.push("--var", name + ":" + value);
      process.stdout.write("[cloudflare-provider] Deploying " + application.name + " (" + (profile || "selected profile") + ") with Wrangler.\n");
      const output = runWrangler(run, process.execPath, wranglerEntry, args, options);
      const url = output.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i)?.[0] || null;
      for (const [name, value] of resolvedSecrets) runWrangler(run, process.execPath, wranglerEntry, ["secret", "put", name, "--config", configPath], { ...options, input: value + "\n" }, { quiet: true });
      return Object.freeze({ provider: "@creator-workspace/provider-cloudflare-deployment", application: application.id, profile: profile || null, config: configPath, sourceCommit: sourceCommit || environment.SOURCE_COMMIT || null, url });
    }
  });
}
