#!/usr/bin/env node
import path from "node:path";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { runApplicationLifecycle } from "../src/lifecycle.mjs";
import { readApplicationManifest } from "../src/manifest.mjs";
import { logger } from "../src/utilities.mjs";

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
  const { manifest } = await readApplicationManifest(applicationDirectory);
  let provider;
  if (command === "deploy") {
    const providerPackage = manifest.creatorWorkspace.deployment?.provider;
    if (!providerPackage) throw new Error("Application manifest does not declare a deployment provider.");
    const require = createRequire(path.join(applicationDirectory, "package.json"));
    const providerManifestPath = require.resolve(providerPackage + "/package.json");
    const providerManifest = JSON.parse(await readFile(providerManifestPath, "utf8"));
    if (providerManifest.creatorWorkspaceProvider?.contractVersion !== 1) {
      throw new Error("Deployment provider " + providerPackage + " does not implement provider contract v1.");
    }
    const providerEntry = require.resolve(providerPackage);
    const providerModule = await import(pathToFileURL(providerEntry).href);
    if (typeof providerModule.createDeploymentProvider !== "function") {
      throw new Error("Deployment provider must export createDeploymentProvider().");
    }
    provider = await providerModule.createDeploymentProvider({ applicationDirectory });
  }

  const result = await runApplicationLifecycle({ applicationDirectory, mode: command, provider });
  logger.info("Application " + result.application.name + " " + command + " completed.");
  if (result.source.commit) logger.info("Source commit: " + result.source.commit);
  if (result.results.deployment?.url) logger.info("Deployment URL: " + result.results.deployment.url);
} catch (error) {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
