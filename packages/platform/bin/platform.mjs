#!/usr/bin/env node
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { runApplicationLifecycle } from "../src/lifecycle.mjs";
import { readApplicationManifest } from "../src/manifest.mjs";
import { loadDeploymentProvider } from "../src/deployment.mjs";
import { logger } from "../src/utilities.mjs";

const [command, ...args] = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
}

const application = option("--app");
const resultFile = option("--result-file");
if (!application || !["build", "deploy"].includes(command) ||
    (resultFile && command !== "deploy")) {
  process.stderr.write("Usage: creator-platform <build|deploy> --app <application-directory> [--result-file <path>]\n");
  process.exit(2);
}

try {
  const applicationDirectory = path.resolve(application);
  const { contract } = await readApplicationManifest(applicationDirectory);
  const provider = command === "deploy"
    ? await loadDeploymentProvider({
        applicationDirectory,
        providerPackage: contract.deployment.provider
      })
    : undefined;

  const result = await runApplicationLifecycle({ applicationDirectory, mode: command, provider });
  if (resultFile) {
    await writeFile(path.resolve(resultFile), JSON.stringify(result, null, 2) + "\n", "utf8");
  }
  logger.info("Application " + result.application.name + " " + command + " completed.");
  if (result.source.commit) logger.info("Source commit: " + result.source.commit);
  if (result.results.deployment?.url) logger.info("Deployment URL: " + result.results.deployment.url);
} catch (error) {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
