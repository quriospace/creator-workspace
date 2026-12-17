import { Worker } from "node:worker_threads";
import path from "node:path";
import { access, readFile } from "node:fs/promises";
import { logger, resolveWithin, inspectArtifact } from "./utilities.mjs";

export const lifecycleStages = Object.freeze([
  "validate",
  "prepare",
  "build",
  "packageArtifact",
  "deployPrepare",
  "verify"
]);

const blockedEnvironmentKeys = new Set([
  "NODE_AUTH_TOKEN",
  "GITHUB_TOKEN",
  "GH_TOKEN",
  "SSH_AUTH_SOCK",
  "SSH_AGENT_PID"
]);
const blockedEnvironmentPrefixes = [
  "CLOUDFLARE_",
  "CF_",
  "SUPABASE_",
  "GITHUB_",
  "ACTIONS_",
  "RUNNER_",
  "AWS_",
  "AZURE_",
  "GOOGLE_",
  "NPM_",
  "GIT_",
  "SSH_"
];

function applicationEnvironment(environment) {
  return Object.freeze(Object.fromEntries(
    Object.entries(environment).filter(([key]) =>
      !blockedEnvironmentKeys.has(key) &&
      !blockedEnvironmentPrefixes.some(prefix => key.startsWith(prefix))
    )
  ));
}

function invokeHook({ entryPath, stage, context, results, environment }) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./lifecycle-worker.mjs", import.meta.url), {
      workerData: { entryPath, stage, context, results },
      env: environment,
      stdout: true,
      stderr: true
    });
    worker.stdout?.pipe(process.stdout);
    worker.stderr?.pipe(process.stderr);
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      callback(value);
    };
    worker.once("message", message => {
      if (message?.ok) finish(resolve, message.result);
      else finish(reject, new Error(message?.error?.message || "Application lifecycle hook failed."));
    });
    worker.once("error", error => finish(reject, error));
    worker.once("exit", code => {
      if (!settled) finish(reject, new Error("Application lifecycle worker exited without a result (code " + code + ")."));
    });
  });
}

export async function runApplicationLifecycle({ applicationDirectory, mode = "build", environment = process.env, provider }) {
  if (!["build", "deploy"].includes(mode)) throw new Error("Lifecycle mode must be build or deploy.");
  const root = path.resolve(applicationDirectory);
  const manifestPath = path.join(root, "package.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const lifecycleEntry = manifest.creatorPlatform?.lifecycle;
  if (typeof lifecycleEntry !== "string" || !lifecycleEntry.startsWith("./")) {
    throw new Error("Application package.json must declare creatorPlatform.lifecycle as a relative path.");
  }
  const entryPath = resolveWithin(root, lifecycleEntry);
  await access(entryPath);

  const artifactDirectory = resolveWithin(root, manifest.creatorPlatform.artifact || "dist");
  const appEnvironment = applicationEnvironment(environment);
  const context = Object.freeze({
    application: Object.freeze({ name: manifest.name, version: manifest.version }),
    source: Object.freeze({ commit: typeof environment.SOURCE_COMMIT === "string" ? environment.SOURCE_COMMIT : null }),
    environment: appEnvironment,
    paths: Object.freeze({ root, manifest: manifestPath, artifact: artifactDirectory })
  });
  const results = {};
  const run = async stage => {
    logger.info("Running application lifecycle: " + stage);
    const result = await invokeHook({
      entryPath,
      stage,
      context,
      results: Object.freeze({ ...results }),
      environment: appEnvironment
    });
    if (result !== undefined) results[stage] = result;
  };

  for (const stage of lifecycleStages.slice(0, 4)) await run(stage);
  // Mandatory platform-owned inspection runs regardless of any app-specific packaging hook.
  const artifact = await inspectArtifact(artifactDirectory, { applicationRoot: root });
  results.artifact = artifact;

  if (mode === "deploy") {
    await run("deployPrepare");
    if (!provider || typeof provider.deploy !== "function") throw new Error("A deployment provider is required.");
    const deploymentConfig = results.deployPrepare;
    if (!deploymentConfig || typeof deploymentConfig !== "object") {
      throw new Error("Application deployPrepare must return deployment configuration.");
    }
    logger.info("Deploying application through the configured provider.");
    results.deployment = await provider.deploy({
      applicationDirectory: root,
      deploymentConfig,
      environment,
      application: context.application
    });
    await run("verify");
  }

  return Object.freeze({
    application: context.application,
    source: context.source,
    artifact,
    results: Object.freeze(results)
  });
}
