import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { access } from "node:fs/promises";

function resolveWithin(root, relativePath) {
  const absoluteRoot = path.resolve(root);
  const absolutePath = path.resolve(absoluteRoot, relativePath);
  if (absolutePath !== absoluteRoot && !absolutePath.startsWith(absoluteRoot + path.sep)) {
    throw new Error("Cloudflare config path escapes the application package.");
  }
  return absolutePath;
}

const reservedRuntimeBindings = new Set([
  "CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "GITHUB_TOKEN",
  "GH_TOKEN", "NODE_AUTH_TOKEN", "ACTIONS_RUNTIME_TOKEN"
]);

function bindingNames(value, label) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every(name => typeof name === "string" && /^[A-Z][A-Z0-9_]*$/.test(name))) {
    throw new Error("Cloudflare deployment runtimeBindings." + label + " must be an array of environment binding names.");
  }
  if (new Set(value).size !== value.length) {
    throw new Error("Cloudflare deployment runtimeBindings." + label + " must not contain duplicate names.");
  }
  if (value.some(name => reservedRuntimeBindings.has(name))) {
    throw new Error("Cloudflare deployment runtimeBindings must not expose deployment or CI credentials.");
  }
  return value;
}

function runWrangler(run, nodePath, wranglerEntry, args, options, { quiet = false } = {}) {
  const result = run(nodePath, [wranglerEntry, ...args], options);
  if (!quiet && result.stdout) process.stdout.write(result.stdout);
  if (!quiet && result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Cloudflare Wrangler " + args[0] + " failed with exit code " + result.status + ".");
  return quiet ? "" : (result.stdout || "") + "\n" + (result.stderr || "");
}

export async function createDeploymentProvider({ wranglerEntry, run = spawnSync } = {}) {
  if (!wranglerEntry) {
    const require = createRequire(import.meta.url);
    wranglerEntry = require.resolve("wrangler");
  }
  return Object.freeze({
    async deploy({ applicationDirectory: appRoot, deploymentConfig, deploymentEnvironment = "production", environment, application }) {
      if (!["preview", "production"].includes(deploymentEnvironment)) throw new Error("Cloudflare deployment environment must be preview or production.");
      const configFile = deploymentEnvironment === "preview" ? deploymentConfig.previewConfigFile : deploymentConfig.configFile;
      if (deploymentEnvironment === "preview" && typeof configFile !== "string") {
        throw new Error("Cloudflare Preview deployment requires a declared previewConfigFile.");
      }
      if (typeof configFile !== "string" || path.isAbsolute(configFile) || path.win32.isAbsolute(configFile)) {
        throw new Error("Cloudflare provider requires deployment.config.configFile as a relative path.");
      }
      const configPath = resolveWithin(appRoot, configFile);
      const token = environment.CLOUDFLARE_API_TOKEN;
      const accountId = environment.CLOUDFLARE_ACCOUNT_ID;
      if (!token) throw new Error("CLOUDFLARE_API_TOKEN is required for Cloudflare deployment.");
      if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID is required for Cloudflare deployment.");

      const runtimeBindings = deploymentConfig.runtimeBindings ?? {};
      if (!runtimeBindings || typeof runtimeBindings !== "object" || Array.isArray(runtimeBindings) ||
          Object.keys(runtimeBindings).some(key => !["variables", "secrets"].includes(key))) {
        throw new Error("Cloudflare deployment runtimeBindings must contain only variables and secrets arrays.");
      }
      const variables = bindingNames(runtimeBindings.variables, "variables");
      const secrets = bindingNames(runtimeBindings.secrets, "secrets");
      if (new Set([...variables, ...secrets]).size !== variables.length + secrets.length) {
        throw new Error("Cloudflare deployment runtime binding names must be unique across variables and secrets.");
      }
      const resolvedVariables = variables.map(name => {
        const value = environment[name];
        if (typeof value !== "string" || value.length === 0) throw new Error("Cloudflare deployment requires runtime variable " + name + ".");
        return [name, value];
      });
      const resolvedSecrets = secrets.map(name => {
        const value = environment[name];
        if (typeof value !== "string" || value.length === 0) throw new Error("Cloudflare deployment requires runtime secret " + name + ".");
        return [name, value];
      });

      await access(configPath);
      const deployEnvironment = {
        PATH: environment.PATH || process.env.PATH || "",
        HOME: environment.HOME || process.env.HOME || "",
        ...(environment.SystemRoot ? { SystemRoot: environment.SystemRoot } : {}),
        CLOUDFLARE_API_TOKEN: token,
        CLOUDFLARE_ACCOUNT_ID: accountId,
        WRANGLER_SEND_METRICS: "false"
      };
      const baseOptions = { cwd: appRoot, env: deployEnvironment, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] };
      const deployArgs = ["deploy", "--config", configPath];
      for (const [name, value] of resolvedVariables) deployArgs.push("--var", name + ":" + value);

      process.stdout.write("[cloudflare-provider] Deploying " + application.name + " with Wrangler.\n");
      const output = runWrangler(run, process.execPath, wranglerEntry, deployArgs, baseOptions);
      const url = output.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i)?.[0] || null;

      // Install secrets after the Worker exists. Values travel over stdin,
      // never as command-line arguments or logged output.
      for (const [name, value] of resolvedSecrets) {
        runWrangler(run, process.execPath, wranglerEntry,
          ["secret", "put", name, "--config", configPath],
          { ...baseOptions, input: value + "\n" },
          { quiet: true });
      }

      return Object.freeze({
        provider: "@creator-workspace/provider-cloudflare-deployment",
        application: application.id,
        config: configPath,
        sourceCommit: environment.SOURCE_COMMIT || null,
        url
      });
    }
  });
}
