import { spawnSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";

export async function validate(context) {
  const manifest = JSON.parse(await readFile(context.paths.manifest, "utf8"));
  if (manifest.name !== "@creator-workspace/idea-garden") throw new Error("Unexpected package identity.");
  if (manifest.creatorPlatform?.provider !== "cloudflare") throw new Error("Idea Garden must declare its Cloudflare provider.");
  if (!manifest.scripts?.build) throw new Error("Idea Garden must own a build script.");
  await access(path.join(context.paths.root, "wrangler.jsonc"));
  await access(path.join(context.paths.root, "worker/index.mjs"));
  return { valid: true };
}

export async function build(context) {
  const result = spawnSync("npm", ["run", "build"], {
    cwd: context.paths.root,
    env: process.env,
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
  if (!url) throw new Error("Cloudflare did not report a workers.dev URL.");
  const page = await fetch(url);
  if (!page.ok) throw new Error("Idea Garden returned HTTP " + page.status + ".");
  const html = await page.text();
  if (!html.includes("Idea Garden")) throw new Error("Deployed page does not contain the expected application title.");

  const health = await fetch(new URL("/health", url));
  if (!health.ok) throw new Error("Idea Garden health endpoint returned HTTP " + health.status + ".");
  const status = await health.json();
  if (status.application !== "idea-garden" || status.status !== "ok") {
    throw new Error("Idea Garden health endpoint returned an unexpected response.");
  }
  return { verified: true, url, pageStatus: page.status, healthStatus: health.status };
}
