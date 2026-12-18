import { spawnSync } from "node:child_process";
import path from "node:path";

export async function validate(context) {
  if (context.application.id !== "idea-garden") throw new Error("Unexpected application identity.");
  if (!context.capabilities["idea-tags"]?.provides.includes("ideas.suggestTags")) {
    throw new Error("Idea Garden requires the idea-tags capability.");
  }
  if (!context.capabilities.turnstile?.provides.includes("turnstile.verify")) {
    throw new Error("Idea Garden requires the Turnstile access-gate capability.");
  }
  if (!context.environment.APP_CONFIG_IDENTITY_HUB_URL) {
    throw new Error("Idea Garden requires APP_CONFIG_IDENTITY_HUB_URL for the shared identity client.");
  }
  if (path.basename(context.paths.artifact) !== "dist") throw new Error("Idea Garden artifact directory must be dist.");
  return { valid: true, capabilities: Object.keys(context.capabilities) };
}

export async function build(context) {
  const result = spawnSync("npm", ["run", "build"], {
    cwd: context.paths.root,
    env: {
      ...process.env,
      IDENTITY_HUB_URL: process.env.APP_CONFIG_IDENTITY_HUB_URL || "",
    },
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
  const request = async (pathname, options = {}) => {
    try {
      const response = await fetch(new URL(pathname, url), { ...options, redirect: "manual" });
      const body = ["/health", "/_platform/turnstile/challenge"].includes(pathname)
        ? await response.text()
        : null;
      return { pathname, status: response.status, ok: response.ok, location: response.headers.get("location"), body };
    } catch (error) {
      return { pathname, error: error instanceof Error ? error.message : String(error) };
    }
  };
  let [page, health, tags, challenge, appScript, styles] = await Promise.all([
    request("/"),
    request("/health"),
    request("/api/ideas/tags", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ title: "Community garden", note: "Shared planting tools" })
    }),
    request("/_platform/turnstile/challenge"),
    request("/app.js"),
    request("/styles.css")
  ]);
  if (sourceCommit) {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      let currentRevision = null;
      try { currentRevision = JSON.parse(health.body || "null")?.sourceCommit || null; } catch {}
      if (health.status === 200 && currentRevision === sourceCommit) break;
      if (attempt < 9) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        health = await request("/health");
      }
    }
  }
  const failures = [];
  for (const result of [page, health, tags, challenge, appScript, styles]) {
    if (result.error) failures.push(result.pathname + " request failed: " + result.error);
  }
  if (page.status !== 302 || !page.location?.includes("/_platform/turnstile/challenge")) {
    failures.push("/ did not redirect unauthenticated visitors to the Turnstile challenge.");
  }
  if (tags.status !== 403) failures.push("/api/ideas/tags did not reject an unauthenticated request with HTTP 403.");
  for (const result of [appScript, styles]) {
    if (result.status !== 302 || !result.location?.includes("/_platform/turnstile/challenge")) {
      const location = result.location ? " (Location: " + result.location + ")" : "";
      failures.push(result.pathname + " returned HTTP " + String(result.status) + location +
        "; expected a 302 redirect to the Turnstile challenge.");
    }
  }
  if (health.status !== 200) failures.push("/health returned HTTP " + health.status + ".");
  if (health.ok) {
    try {
      const status = JSON.parse(health.body);
      if (sourceCommit && status.sourceCommit !== sourceCommit) failures.push("/health reported source revision " + String(status.sourceCommit) + " instead of deployed revision " + sourceCommit + ".");
      if (status.application !== "idea-garden" || status.status !== "ok" ||
          !Array.isArray(status.capabilities) ||
          !status.capabilities.includes("idea-tags") ||
          !status.capabilities.includes("turnstile")) {
        failures.push("/health returned an unexpected application or capability response.");
      }
    } catch {
      failures.push("/health did not return valid JSON.");
    }
  }
  if (challenge.status !== 200 || !challenge.body?.includes("cf-turnstile") ||
      !challenge.body.includes("project_access") || !challenge.body.includes("data-sitekey")) {
    failures.push("Turnstile challenge page did not render the expected widget configuration.");
  }
  if (failures.length) throw new Error("Idea Garden live verification failed: " + failures.join(" "));
  return {
    verified: true,
    url,
    pageStatus: page.status,
    healthStatus: health.status,
    apiStatus: tags.status,
    challengeStatus: challenge.status,
    appScriptStatus: appScript.status,
    stylesStatus: styles.status
  };
}
