import path from "node:path";
import { spawnSync } from "node:child_process";
import { access } from "node:fs/promises";
import { logger, resolveWithin } from "../utilities.mjs";

export function createCloudflareProvider({ platformDirectory }) {
  return {
    async deploy({ applicationDirectory, deploymentConfig, environment, application }) {
      const token = environment.CLOUDFLARE_API_TOKEN;
      const accountId = environment.CLOUDFLARE_ACCOUNT_ID;
      if (!token) throw new Error("CLOUDFLARE_API_TOKEN is required for Cloudflare deployment.");
      if (!accountId) throw new Error("CLOUDFLARE_ACCOUNT_ID is required for Cloudflare deployment.");
      if (typeof deploymentConfig.config !== "string") throw new Error("Cloudflare deployment config path is required.");

      const configPath = resolveWithin(applicationDirectory, deploymentConfig.config);
      await access(configPath);
      const executable = path.join(
        platformDirectory,
        "node_modules",
        ".bin",
        process.platform === "win32" ? "wrangler.cmd" : "wrangler"
      );
      const deployEnvironment = {
        PATH: environment.PATH || process.env.PATH || "",
        HOME: environment.HOME || process.env.HOME || "",
        ...(environment.SystemRoot ? { SystemRoot: environment.SystemRoot } : {}),
        CLOUDFLARE_API_TOKEN: token,
        CLOUDFLARE_ACCOUNT_ID: accountId,
        WRANGLER_SEND_METRICS: "false"
      };
      logger.info("Deploying " + application.name + " with Wrangler.");
      const result = spawnSync(executable, ["deploy", "--config", configPath], {
        cwd: applicationDirectory,
        env: deployEnvironment,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"]
      });
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error("Wrangler deployment failed with exit code " + result.status + ".");
      const output = (result.stdout || "") + "\n" + (result.stderr || "");
      const url = output.match(/https:\/\/[a-z0-9.-]+\.workers\.dev/i)?.[0] || null;
      return Object.freeze({
        provider: "cloudflare",
        application: application.name,
        config: configPath,
        sourceCommit: environment.SOURCE_COMMIT || null,
        url
      });
    }
  };
}
