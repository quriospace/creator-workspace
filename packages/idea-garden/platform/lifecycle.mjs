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

  const request = async pathname => {
    try {
      const response = await fetch(new URL(pathname, url));
      const body = pathname === "/" || pathname === "/health" ? await response.text() : null;
      return { pathname, status: response.status, ok: response.ok, body };
    } catch (error) {
      return {
        pathname,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  };

  // Collect every result before evaluating the deployment so one failure does not
  // hide the health or static-asset diagnostics.
  const [page, health, appScript, styles] = await Promise.all([
    request("/"),
    request("/health"),
    request("/app.js"),
    request("/styles.css")
  ]);

  const failures = [];
  for (const result of [page, health, appScript, styles]) {
    if (result.error) failures.push(result.pathname + " request failed: " + result.error);
    else if (!result.ok) failures.push(result.pathname + " returned HTTP " + result.status + ".");
  }

  if (page.ok && !page.body.includes("Idea Garden")) {
    failures.push("/ did not contain the expected Idea Garden title.");
  }

  let healthStatus;
  if (health.ok) {
    try {
      const status = JSON.parse(health.body);
      if (status.application !== "idea-garden" || status.status !== "ok") {
        failures.push("/health returned an unexpected response.");
      }
    } catch {
      failures.push("/health did not return valid JSON.");
    }
  }

  if (failures.length) {
    throw new Error("Idea Garden live verification failed: " + failures.join(" "));
  }

  return {
    verified: true,
    url,
    pageStatus: page.status,
    healthStatus: health.status,
    appScriptStatus: appScript.status,
    stylesStatus: styles.status
  };
}
