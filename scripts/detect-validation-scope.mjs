import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const GROUPS = ["workspace", "backend", "browser", "release", "mcp", "production", "release_tags"];
const VALIDATION_GROUPS = ["workspace", "backend", "browser", "release", "mcp"];
const emptyScope = () => Object.fromEntries(GROUPS.map(group => [group, false]));
const fullValidation = () => Object.fromEntries(VALIDATION_GROUPS.map(group => [group, true]));
function selectAllValidation(scope) { for (const group of VALIDATION_GROUPS) scope[group] = true; }

function isDocumentation(file) {
  if (/\.md$/i.test(file)) {
    return /^(?:README|AGENTS|CONTRIBUTING|CODE_OF_CONDUCT|SECURITY|CHANGELOG)\.md$/i.test(file) ||
      /^governance\/.*\.md$/i.test(file) || /^docs\/.*\.md$/i.test(file) ||
      file === "releases/requests/README.md";
  }
  return /^(?:LICENSE|NOTICE|CODE_OF_CONDUCT|CONTRIBUTING)(?:\..+)?$/i.test(file);
}

const productionBuildScripts = new Set([
  "scripts/build-capabilities.mjs", "scripts/build-project.mjs",
  "scripts/prepare-project-sources.mjs", "scripts/generate-runtime-registry.mjs",
  "scripts/project-routes.mjs", "scripts/build-worker-assets.sh",
  "scripts/build-runtime.sh", "scripts/build-site.sh"
]);
const productionBuildConfig = new Set([
  "package.json", "package-lock.json", "npm-shrinkwrap.json",
  "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb", "wrangler.jsonc"
]);
const workspaceScripts = new Set([
  "scripts/detect-validation-scope.mjs", "scripts/build-capabilities.mjs",
  "scripts/build-project.mjs", "scripts/prepare-project-sources.mjs",
  "scripts/test-independent-project-build.mjs", "scripts/create-project.mjs",
  "scripts/generate-runtime-registry.mjs", "scripts/project-routes.mjs",
  "scripts/validate-workspace.mjs", "scripts/validate-preview-artifact.mjs",
  "scripts/build-worker-assets.sh", "scripts/build-preview.sh",
  "scripts/build-runtime.sh", "scripts/build-site.sh", "scripts/build-test-site.sh"
]);

export function detectScope(files, { runAll = false, mcpSourcePresent = true } = {}) {
  if (runAll) {
    const scope = { ...emptyScope(), ...fullValidation() };
    if (!mcpSourcePresent) scope.mcp = false;
    return scope;
  }
  const scope = emptyScope();
  for (const raw of files) {
    const file = raw.replace(/^\.\//, "").replace(/\\/g, "/");
    if (!file || isDocumentation(file)) continue;
    if (file === "releases/portfolio.json") {
      Object.assign(scope, { workspace: true, browser: true, release: true, production: true });
      continue;
    }
    if (/^releases\/requests\/[^/]+\.json$/.test(file)) {
      scope.release = true; scope.release_tags = true; continue;
    }
    if (file.startsWith(".github/workflows/") || file.startsWith(".github/actions/")) {
      selectAllValidation(scope); continue;
    }
    if (file.startsWith("tools/remote-playwright-mcp/") || file === "kit/manifest.json") {
      scope.mcp = true; continue;
    }
    if (file === "scripts/create-release-tags.sh" || file === "scripts/validate-release-requests.mjs") {
      scope.release = true; continue;
    }
    if (file === "scripts/validate-backend.mjs" || file.startsWith("supabase/") ||
        file.startsWith("capabilities/supabase-data/") || /^projects\/[^/]+\/src\/lib\//.test(file)) {
      scope.backend = true;
      if (file.startsWith("capabilities/") || file.startsWith("projects/")) {
        scope.workspace = true; scope.browser = true;
      }
      continue;
    }
    if (file.startsWith("tests/e2e/") || file === "playwright.config.ts") {
      scope.browser = true; continue;
    }
    if (file.startsWith("tests/")) {
      if (["tests/validation-scope.test.mjs", "tests/project-routes.test.mjs",
        "tests/runtime.test.ts", "tests/runtime-registry.test.mjs"].includes(file)) scope.workspace = true;
      else if (file === "tests/release-requests.test.mjs") scope.release = true;
      else selectAllValidation(scope);
      continue;
    }
    if (file.startsWith("scripts/")) {
      if (workspaceScripts.has(file)) { scope.workspace = true; if (productionBuildScripts.has(file)) scope.production = true; }
      else selectAllValidation(scope);
      continue;
    }
    if (file.startsWith("platform/browser/")) { scope.workspace = true; scope.browser = true; scope.production = true; scope.mcp = true; continue; }
    if (file.startsWith("platform/mcp/")) {
      scope.workspace = true; scope.browser = true; scope.production = true; scope.mcp = true; continue;
    }
    if (file.startsWith("platform/") || file.startsWith("src/") || file.startsWith("schemas/")) {
      scope.workspace = true; scope.browser = true; scope.production = true;
      if ((file === "src/worker.ts" || file.startsWith("platform/runtime/")) && mcpSourcePresent) scope.mcp = true;
      continue;
    }
    if (file.startsWith("projects/") || file.startsWith("capabilities/") || file.startsWith("starter/")) {
      scope.workspace = true; scope.browser = true; continue;
    }
    if (file === ".gitignore") { scope.workspace = true; scope.browser = true; continue; }
    if (productionBuildConfig.has(file)) {
      selectAllValidation(scope);
      scope.production = true;
      continue;
    }
    selectAllValidation(scope);
  }
  if (!mcpSourcePresent) scope.mcp = false;
  return scope;
}

function resolveFiles() {
  const event = process.env.EVENT_NAME;
  if (event === "workflow_dispatch") return { files: [], runAll: true, base: null, head: process.env.HEAD_SHA || null };
  const base = event === "pull_request" ? process.env.PR_BASE_SHA : process.env.PUSH_BEFORE_SHA;
  const head = event === "pull_request" ? process.env.PR_HEAD_SHA : process.env.HEAD_SHA;
  if (!base || !head || !/^[0-9a-f]{40}$/i.test(base) || !/^[0-9a-f]{40}$/i.test(head)) {
    return { files: [], runAll: true, base: base || null, head: head || null };
  }
  for (const sha of [base, head]) {
    try { execFileSync("git", ["cat-file", "-e", sha + "^{commit}"], { stdio: "ignore" }); }
    catch { return { files: [], runAll: true, base, head }; }
  }
  const files = execFileSync("git", ["diff", "--name-only", base, head], { encoding: "utf8" }).split("\n").filter(Boolean);
  return { files, runAll: false, base, head };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = resolveFiles();
  const scope = detectScope(result.files, { runAll: result.runAll, mcpSourcePresent: existsSync("platform/mcp/src/index.ts") });
  scope.base_sha = result.base; scope.head_sha = result.head;
  const output = GROUPS.map(group => group + "=" + scope[group] + "\n").join("");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  else process.stdout.write(output);
  if (process.env.SCOPE_JSON_PATH) writeFileSync(process.env.SCOPE_JSON_PATH, JSON.stringify(scope) + "\n");
}
