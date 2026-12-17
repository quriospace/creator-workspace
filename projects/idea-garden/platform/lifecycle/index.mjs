export async function validate(context) {
  const manifest = JSON.parse(await (await import("node:fs/promises")).readFile(context.paths.manifest, "utf8"));
  if (manifest.name !== "@creator-workspace/idea-garden") throw new Error("Unexpected application package name.");
  if (manifest.creatorPlatform?.provider !== "cloudflare") throw new Error("Idea Garden must declare the Cloudflare provider.");
  const fs = await import("node:fs/promises");
  await fs.access(context.platform.resolveWithin(context.paths.root, "wrangler.jsonc"));
  await fs.access(context.platform.resolveWithin(context.paths.root, "worker/index.ts"));
  return { valid: true };
}

export async function prepare(context) {
  context.platform.logger.info("Preparing the Idea Garden application build.");
  return { outputDirectory: context.paths.artifact };
}

export async function build(context) {
  const { spawnSync } = await import("node:child_process");
  const result = spawnSync("npm", ["run", "build"], {
    cwd: context.paths.root,
    env: { ...context.environment, VITE_SUPABASE_APP_ID: "idea-garden" },
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"]
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error("Idea Garden build failed with exit code " + result.status + ".");
  return { outputDirectory: context.paths.artifact };
}

export async function packageArtifact(context) {
  return context.platform.inspectArtifact(context.paths.artifact);
}

export async function deployPrepare() {
  return { config: "wrangler.jsonc" };
}

export async function verify(context) {
  const url = context.results.deployment?.url;
  if (!url) throw new Error("Wrangler did not report a workers.dev URL; deployment cannot be verified.");
  const response = await fetch(url, { redirect: "follow" });
  if (!response.ok) throw new Error("Deployed Idea Garden returned HTTP " + response.status + ".");
  const html = await response.text();
  if (!html.toLowerCase().includes("idea garden")) throw new Error("Deployed response did not contain the Idea Garden page title.");

  const apiResponse = await fetch(new URL("/api/learning-assistant/status", url), { redirect: "manual" });
  if (apiResponse.status !== 401) {
    throw new Error("The deployed Learning Assistant endpoint did not enforce its session boundary (expected HTTP 401, received " + apiResponse.status + ").");
  }
  return { verified: true, url, status: response.status, unauthenticatedApiStatus: apiResponse.status };
}
