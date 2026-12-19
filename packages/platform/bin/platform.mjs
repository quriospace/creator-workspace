#!/usr/bin/env node
import path from "node:path";
import { writeFile } from "node:fs/promises";
import { runApplicationLifecycle } from "../src/lifecycle.mjs";
import { readApplicationManifest } from "../src/manifest.mjs";
import { runApplicationMigrations } from "../src/migrations.mjs";
import { deployApplicationArtifact, loadDeploymentProvider } from "../src/deployment.mjs";
import { logger } from "../src/utilities.mjs";

const [command, ...args] = process.argv.slice(2);
function option(name) {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
}

const application = option("--app");
const environment = option("--environment");
const resultFile = option("--result-file");
const providerRoot = option("--provider-root");
const deploymentCommand = command === "deploy" || command === "deploy-artifact";
if (!application || !["build", "deploy", "deploy-artifact", "migrate"].includes(command) ||
    (resultFile && !deploymentCommand) ||
    (command === "migrate" && !["development", "production"].includes(environment)) ||
    (deploymentCommand && !["preview", "production"].includes(environment)) ||
    (command === "build" && environment !== undefined) ||
    (providerRoot !== undefined && !deploymentCommand) ||
    (args.includes("--provider-root") && !providerRoot)) {
  process.stderr.write("Usage: creator-platform build --app <application-directory>\n       creator-platform deploy --app <application-directory> --environment <preview|production> [--provider-root <trusted-package-directory>] [--result-file <path>]\n       creator-platform deploy-artifact --app <application-directory> --environment <preview|production> [--provider-root <trusted-package-directory>] [--result-file <path>]\n       creator-platform migrate --app <application-directory> --environment <development|production>\n");
  process.exit(2);
}

try {
  const applicationDirectory = path.resolve(application);
  if (command === "migrate") {
    const result = await runApplicationMigrations({ applicationDirectory, environment });
    logger.info("Database migrations completed for " + result.schema + " (" + environment + ").");
    for (const name of result.applied) logger.info("Applied " + name);
    logger.info(result.alreadyApplied + " migration(s) already applied.");
  } else {
    const { contract } = await readApplicationManifest(applicationDirectory);
    const provider = deploymentCommand
      ? await loadDeploymentProvider({
          applicationDirectory,
          providerPackage: contract.deployment.provider,
          providerRoot: providerRoot ? path.resolve(providerRoot) : undefined,
          skipDependencyInstall: Boolean(providerRoot)
        })
      : undefined;

    const result = command === "deploy-artifact"
      ? await deployApplicationArtifact({ applicationDirectory, deploymentEnvironment: environment, provider })
      : await runApplicationLifecycle({ applicationDirectory, mode: command, provider, deploymentEnvironment: environment });
    if (resultFile) {
      await writeFile(path.resolve(resultFile), JSON.stringify(result, null, 2) + "\n", "utf8");
    }
    logger.info("Application " + result.application.name + " " + command + " completed.");
    if (result.source.commit) logger.info("Source commit: " + result.source.commit);
    if (result.results.deployment?.url) logger.info("Deployment URL: " + result.results.deployment.url);
  }
} catch (error) {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
