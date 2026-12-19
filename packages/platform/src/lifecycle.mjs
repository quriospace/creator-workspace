import { Worker } from "node:worker_threads";
import { readApplicationManifest, resolveApplicationCapabilities } from "./manifest.mjs";
import { inspectArtifact, logger } from "./utilities.mjs";

export const lifecycleStages = Object.freeze(["validate", "prepare", "build", "packageArtifact", "verify"]);

const blockedEnvironmentKeys = new Set(["NODE_AUTH_TOKEN", "GITHUB_TOKEN", "GH_TOKEN", "SSH_AUTH_SOCK", "SSH_AGENT_PID"]);

function applicationEnvironment(environment) {
  const safe = Object.entries(environment).filter(([key]) =>
    key.startsWith("APP_CONFIG_") || ["PATH", "HOME", "SystemRoot", "TMP", "TEMP", "TMPDIR", "NODE_ENV"].includes(key)
  );
  return Object.freeze(Object.fromEntries(safe.filter(([key]) => !blockedEnvironmentKeys.has(key))));
}

function invokeHook({ entryPath, stage, context, results, environment }) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./lifecycle-worker.mjs", import.meta.url), {
      workerData: { entryPath, stage, context, results },
      env: {
        PATH: environment.PATH || process.env.PATH || "",
        HOME: environment.HOME || process.env.HOME || "",
        ...environment
      },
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

export async function runApplicationLifecycle({ applicationDirectory, mode = "build", environment = process.env, provider, deploymentEnvironment = "production" }) {
  if (!["build", "deploy"].includes(mode)) throw new Error("Lifecycle mode must be build or deploy.");
  const app = await readApplicationManifest(applicationDirectory);
  const capabilities = await resolveApplicationCapabilities(app.root, app.contract);
  const appEnvironment = applicationEnvironment(environment);
  const context = Object.freeze({
    application: Object.freeze({ id: app.contract.id, name: app.manifest.name, version: app.manifest.version }),
    source: Object.freeze({ commit: typeof environment.SOURCE_COMMIT === "string" ? environment.SOURCE_COMMIT : null }),
    environment: appEnvironment,
    paths: Object.freeze({ root: app.root, manifest: app.manifestPath, artifact: app.artifactDirectory }),
    capabilities
  });
  const results = {};
  const run = async stage => {
    logger.info("Running application lifecycle: " + stage);
    const result = await invokeHook({
      entryPath: app.lifecyclePath,
      stage,
      context,
      results: Object.freeze({ ...results }),
      environment: appEnvironment
    });
    if (result !== undefined) results[stage] = result;
  };

  for (const stage of lifecycleStages.slice(0, 4)) await run(stage);
  const artifact = await inspectArtifact(app.artifactDirectory, {
    applicationRoot: app.root,
    entry: app.artifactEntryRelative
  });
  results.artifact = artifact;

  if (mode === "deploy") {
    if (!provider || typeof provider.deploy !== "function") throw new Error("A deployment provider is required.");
    logger.info("Deploying application through provider " + app.contract.deployment.provider + ".");
    if (!["preview", "production"].includes(deploymentEnvironment)) throw new Error("Deployment environment must be preview or production.");
    results.deployment = await provider.deploy({
      applicationDirectory: app.root,
      artifactDirectory: app.artifactDirectory,
      deploymentConfig: app.deploymentConfig,
      deploymentEnvironment,
      environment,
      application: context.application
    });
    await run("verify");
  }

  return Object.freeze({
    application: context.application,
    source: context.source,
    artifact,
    capabilities,
    results: Object.freeze(results)
  });
}
