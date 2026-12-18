import { spawnSync } from "node:child_process";

export async function validate(context) {
  if (context.application.id !== "identity-hub") throw new Error("Unexpected application identity.");
  if (Object.keys(context.capabilities).length) throw new Error("The Identity Hub is a central service, not a runtime capability host.");
  if (!context.application.deployment.config.runtimeBindings.variables.includes("IDENTITY_COOKIE_DOMAIN")) {
    throw new Error("The Identity Hub requires an explicit shared cookie domain.");
  }
  return { valid: true, centralIdentityAuthority: true };
}

export async function build(context) {
  const result = spawnSync("npm", ["run", "build"], {
    cwd: context.paths.root,
    env: { ...process.env, SOURCE_COMMIT: context.source.commit || "" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Identity Hub build failed with exit code " + result.status + ".");
  return { outputDirectory: context.paths.artifact };
}

export async function packageArtifact(context) {
  return { directory: context.paths.artifact };
}

export async function verify(context) {
  const url = context.results.deployment?.url;
  if (!url) throw new Error("Deployment provider did not report an Identity Hub URL.");
  const [health, page] = await Promise.all([
    fetch(new URL("/health", url)),
    fetch(new URL("/", url), { redirect: "manual" })
  ]);
  if (!health.ok) throw new Error("Identity Hub health check failed with HTTP " + health.status + ".");
  const status = await health.json();
  if (status.application !== "identity-hub" || status.status !== "ok") {
    throw new Error("Identity Hub health response was unexpected.");
  }
  if (page.status !== 200) throw new Error("Identity Hub page returned HTTP " + page.status + ".");
  return { verified: true, url, healthStatus: health.status, pageStatus: page.status };
}
