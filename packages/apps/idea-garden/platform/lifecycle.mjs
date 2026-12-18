import { spawnSync } from "node:child_process";
import path from "node:path";

export async function validate(context) {
  if (context.application.id !== "idea-garden") throw new Error("Unexpected application identity.");
  if (!context.capabilities["idea-tags"]?.provides.includes("ideas.suggestTags")) {
    throw new Error("Idea Garden requires the idea-tags capability.");
  }
  if (path.basename(context.paths.artifact) !== "dist") throw new Error("Idea Garden artifact directory must be dist.");
  return { valid: true, capabilities: Object.keys(context.capabilities) };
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
  if (result.status !== 0) throw new Error("Idea Garden build failed with exit code " + result.status + ".");
  return { outputDirectory: context.paths.artifact };
}

export async function packageArtifact(context) {
  return { directory: context.paths.artifact };
}

export async function verify(context) {
  const url = context.results.deployment?.url;
  const sourceCommit = context.source?.commit;
  if (!url) throw new Error("Deployment provider did not report an application URL.");
  const request = async (pathname, options) => {
    try {
      const response = await fetch(new URL(pathname, url), options);
      const body = pathname === "/" || pathname === "/health" || pathname === "/api/ideas/tags"
        ? await response.text()
        : null;
      return { pathname, status: response.status, ok: response.ok, body };
    } catch (error) {
      return { pathname, error: error instanceof Error ? error.message : String(error) };
    }
  };
  const [page, health, tags, appScript, styles] = await Promise.all([
    request("/"),
    request("/health"),
    request("/api/ideas/tags", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Community garden", note: "Shared planting tools" })
    }),
    request("/app.js"),
    request("/styles.css")
  ]);
  const failures = [];
  for (const result of [page, health, tags, appScript, styles]) {
    if (result.error) failures.push(result.pathname + " request failed: " + result.error);
    else if (!result.ok) failures.push(result.pathname + " returned HTTP " + result.status + ".");
  }
  if (page.ok && !page.body.includes("Idea Garden")) failures.push("/ did not contain the expected Idea Garden title.");
  if (health.ok) {
    try {
      const status = JSON.parse(health.body);
      if (sourceCommit && status.sourceCommit !== sourceCommit) failures.push("/health reported source revision " + String(status.sourceCommit) + " instead of deployed revision " + sourceCommit + ".");
      if (status.application !== "idea-garden" || status.status !== "ok" ||
          !Array.isArray(status.capabilities) || !status.capabilities.includes("idea-tags")) {
        failures.push("/health returned an unexpected response.");
      }
    } catch {
      failures.push("/health did not return valid JSON.");
    }
  }
  if (tags.ok) {
    try {
      const result = JSON.parse(tags.body);
      if (JSON.stringify(result.tags) !== JSON.stringify(["community", "garden", "planting", "shared"])) {
        failures.push("/api/ideas/tags returned an unexpected response.");
      }
    } catch {
      failures.push("/api/ideas/tags did not return valid JSON.");
    }
  }
  if (failures.length) throw new Error("Idea Garden live verification failed: " + failures.join(" "));
  return {
    verified: true,
    url,
    pageStatus: page.status,
    healthStatus: health.status,
    tagsStatus: tags.status,
    appScriptStatus: appScript.status,
    stylesStatus: styles.status
  };
}
