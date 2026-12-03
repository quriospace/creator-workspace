import { appendFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const GROUPS = ["build", "backend", "e2e", "release", "scripts", "mcp", "ai", "validation", "production", "release_tags"];
const WORKFLOWS = new Set([
  ".github/workflows/validate-workspace.yml",
  ".github/workflows/preview-projects.yml",
  ".github/workflows/deploy-production.yml",
]);

export function detectScope(files, { runAll = false } = {}) {
  const selected = Object.fromEntries(GROUPS.map((group) => [group, runAll]));
  if (runAll) return selected;

  for (const rawFile of files) {
    const file = rawFile.replace(/^\.\//, "");
    if (!file) continue;

    if (WORKFLOWS.has(file)) selected.validation = true;
    if (
      file === "scripts/detect-validation-scope.mjs" ||
      file === "tests/validation-scope.test.mjs"
    ) {
      selected.validation = true;
      continue;
    }

    if (file.startsWith("scripts/")) selected.scripts = true;

    if (file === "src/worker.js" || file === "tests/ai-worker.test.mjs" || file === "starter/react-vite/src/lib/kit-ai.ts") {
      selected.ai = true;
    }

    if (
      file.startsWith("tools/remote-playwright-mcp/") ||
      file === ".github/workflows/deploy-remote-playwright-mcp.yml" ||
      file === "kit/manifest.json"
    ) {
      selected.mcp = true;
    }

    if (
      file === "scripts/create-project.mjs" ||
      file === "scripts/validate-workspace.mjs" ||
      file.startsWith("projects/_template/") ||
      file.startsWith("starter/") ||
      file === "projects/index.json" ||
      file === "package.json" ||
      file === "creator/profile.defaults.json" ||
      file.startsWith("projects/") ||
      file.startsWith("portfolio/") ||
      file.startsWith("shared/") ||
      file.startsWith("assets/") ||
      file.startsWith("content/") ||
      file.startsWith("images/") ||
      file === "index.html" ||
      file.startsWith("scripts/build-") ||
      file === "wrangler.jsonc"
    ) {
      selected.build = true;
    }

    if (
      file.startsWith("supabase/") ||
      file === "scripts/validate-backend.mjs" ||
      file === "starter/react-vite/src/lib/supabase.ts" ||
      file === "starter/react-vite/src/lib/workspace-data.ts" ||
      /^projects\/[^/]+\/src\/lib\/(supabase|workspace-data)\.ts$/.test(file)
    ) {
      selected.backend = true;
    }

    if (
      file.startsWith("tests/e2e/") ||
      file === "playwright.config.ts" ||
      file.startsWith("projects/") ||
      file.startsWith("portfolio/") ||
      file.startsWith("assets/") ||
      file.startsWith("content/") ||
      file.startsWith("images/") ||
      file.startsWith("shared/") ||
      file === "index.html" ||
      file === "package.json"
    ) {
      selected.e2e = true;
    }

    if (
      file === "scripts/create-release-tags.sh" ||
      file.startsWith("releases/") ||
      file === "portfolio/portfolio.json"
    ) {
      selected.release = true;
    }

    // Only files consumed by the production asset build should trigger a deploy.
    // Project source is published through immutable release tags, not directly from main.
    if (
      file === "index.html" ||
      file.startsWith("assets/") ||
      file.startsWith("content/") ||
      file.startsWith("images/") ||
      file.startsWith("shared/") ||
      file.startsWith("portfolio/") ||
      file === "creator/profile.defaults.json" ||
      file === "package.json" ||
      file === "wrangler.jsonc" ||
      file === "src/worker.js" ||
      file === "scripts/build-worker-assets.sh" ||
      file === "scripts/write-creator-profile.mjs" ||
      /^releases\/requests\/[^/]+\.json$/.test(file)
    ) {
      selected.production = true;
    }

    if (/^releases\/requests\/[^/]+\.json$/.test(file)) {
      selected.release_tags = true;
    }
  }

  return selected;
}

function resolveChangedFiles() {
  const eventName = process.env.EVENT_NAME;
  if (eventName === "workflow_dispatch") return { files: [], runAll: true, baseSha: null, headSha: process.env.HEAD_SHA || null };

  let base;
  let head;
  if (eventName === "pull_request") {
    base = process.env.PR_BASE_SHA;
    head = process.env.PR_HEAD_SHA;
    if (!base || !head) return { files: [], runAll: true, baseSha: base || null, headSha: head || null };
  } else {
    base = process.env.PUSH_BEFORE_SHA;
    head = process.env.HEAD_SHA;
    if (!base || /^0+$/.test(base)) return { files: [], runAll: true, baseSha: base || null, headSha: head || null };
  }

  console.log(`Comparing changed paths from ${base} to ${head}`);
  const output = execFileSync("git", ["diff", "--name-only", base, head], { encoding: "utf8" });
  return { files: output.split("\n"), runAll: false, baseSha: base, headSha: head };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { files, runAll, baseSha, headSha } = resolveChangedFiles();
  const scope = detectScope(files, { runAll });
  scope.base_sha = baseSha;
  scope.head_sha = headSha;
  const output = GROUPS.map((group) => `${group}=${scope[group]}\n`).join("");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  else process.stdout.write(output);
  if (process.env.SCOPE_JSON_PATH) writeFileSync(process.env.SCOPE_JSON_PATH, JSON.stringify(scope) + "\n");
  console.log("Selected test groups: " + GROUPS.map((group) => `${group}=${scope[group]}`).join(" "));
}
