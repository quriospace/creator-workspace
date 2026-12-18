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

export async function createDeploymentProvider() {
  const require = createRequire(import.meta.url);
  const wranglerEntry = require.resolve("wrangler");
  return Object.freeze({
    async deploy({ applicationDirectory: appRoot, deploymentConfig, environment, application }) {
      const configFile = deploymentConfig.configFile;
      if (typeof configFile !== "string" || path.isAbsolute(configFile) || path.win32.isAbsolute(configFile)) {
        throw new Error("Cloudflare provider requires deployment.config.configFile as a relative path.");
      }
      const configPath = resolveWithin(appRoot, configFile);
      const token = environment.CLOUDFLARE_API_TOKEN;
      const accountId = environment.CLOUDFLARE_ACCOUNT_ID;
      if (!token) throw new Error("CLOUDFLARE_API_TOKEN is required for Cloudflare deployment.");
      if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID is required for Cloudflare deployment.");
      await access(configPath);
      const deployEnvironment = {
        PATH: environment.PATH || process.env.PATH || "",
        HOME: environment.HOME || process.env.HOME || "",
        ...(environment.SystemRoot ? { SystemRoot: environment.SystemRoot } : {}),
        CLOUDFLARE_API_TOKEN: token,
        CLOUDFLARE_ACCOUNT_ID: accountId,
        WRANGLER_SEND_METRICS: "false"
      };
      process.stdout.write("[cloudflare-provider] Deploying " + application.name + " with Wrangler.\n");
      const result = spawnSync(process.execPath, [wranglerEntry, "deploy", "--config", configPath], {
        cwd: appRoot,
        env: deployEnvironment,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"]
      });
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error("Cloudflare deployment failed with exit code " + result.status + ".");
      const output = (result.stdout || "") + "\n" + (result.stderr || "");
      const url = output.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i)?.[0] || null;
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
