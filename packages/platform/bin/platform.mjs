#!/usr/bin/env node
import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { runApplicationLifecycle } from "../src/lifecycle.mjs";
import { createCloudflareProvider } from "../src/providers/cloudflare.mjs";
import { logger } from "../src/utilities.mjs";

const platformDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [command, ...args] = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
}
const application = option("--app");
if (!application || !["build", "deploy"].includes(command)) {
  process.stderr.write("Usage: creator-platform <build|deploy> --app <application-directory>\n");
  process.exit(2);
}
try {
  const applicationDirectory = path.resolve(application);
  const manifest = JSON.parse(await readFile(path.join(applicationDirectory, "package.json"), "utf8"));
  let provider;
  if (command === "deploy") {
    if (manifest.creatorPlatform?.provider !== "cloudflare") {
      throw new Error("Unsupported application provider: " + String(manifest.creatorPlatform?.provider));
    }
    provider = createCloudflareProvider({ platformDirectory });
  }
  const result = await runApplicationLifecycle({ applicationDirectory, mode: command, provider });
  logger.info("Application " + result.application.name + " " + command + " completed.");
  if (result.source.commit) logger.info("Source commit: " + result.source.commit);
  if (result.results.deployment?.url) logger.info("Deployment URL: " + result.results.deployment.url);
} catch (error) {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
