import { appendFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const GROUPS = [
  "build", "backend", "e2e", "release", "scripts", "mcp", "validation",
  "routes", "runtime", "registry", "production", "release_tags"
];
const VALIDATION_GROUPS = GROUPS.filter(group => !["production", "release_tags"].includes(group));

function emptyScope() {
  return Object.fromEntries(GROUPS.map(group => [group, false]));
}
function fullValidation() {
  const scope = emptyScope();
  for (const group of VALIDATION_GROUPS) scope[group] = true;
  return scope;
}
function documentationOnly(file) {
  return /(?:^|\/)README\.md$/i.test(file) ||
    /\.md$/i.test(file) ||
    /^(?:LICENSE|NOTICE|CODE_OF_CONDUCT|CONTRIBUTING)(?:\..+)?$/i.test(file);
}

export function detectScope(files, { runAll = false } = {}) {
  if (runAll) return { ...fullValidation(), production: false, release_tags: false };
  const scope = emptyScope();
  for (const raw of files) {
    const file = raw.replace(/^\.\//, "").replace(/\\/g, "/");
    if (!file) continue;
    if (documentationOnly(file)) continue;

    if (file === ".gitignore") {
      scope.build = true;
      scope.e2e = true;
      continue;
    }
    if (file === "releases/portfolio.json") {
      Object.assign(scope, { build: true, e2e: true, release: true, registry: true, production: true });
      continue;
    }
    if (/^releases\/requests\/[^/]+\.json$/.test(file)) {
      scope.release = true;
      scope.release_tags = true;
      continue;
    }
    if (file.startsWith(".github/workflows/") || file.startsWith(".github/actions/")) {
      Object.assign(scope, fullValidation());
      continue;
    }
    if (file === "scripts/detect-validation-scope.mjs" || file === "tests/validation-scope.test.mjs") {
      scope.validation = true;
      continue;
    }
    if (file === "scripts/project-routes.mjs" || file === "tests/project-routes.test.mjs") {
      if (file.startsWith("scripts/")) scope.scripts = true;
      scope.routes = true;
      scope.registry = true;
      scope.build = true;
      scope.validation ||= file === "scripts/detect-validation-scope.mjs";
      continue;
    }
    if (file === "scripts/generate-runtime-registry.mjs" || file === "tests/runtime-registry.test.mjs") {
      if (file.startsWith("scripts/")) scope.scripts = true;
      scope.registry = true;
      scope.build = true;
      continue;
    }
    if (file === "tests/runtime.test.ts" || file.startsWith("platform/runtime/") || file === "src/worker.ts") {
      scope.runtime = true;
      scope.build = true;
      scope.e2e = true;
      continue;
    }
    if (file.startsWith("tests/e2e/") || file === "playwright.config.ts") {
      scope.e2e = true;
      continue;
    }
    if (file === "scripts/validate-backend.mjs" || file.startsWith("supabase/") ||
        file.startsWith("capabilities/supabase-data/") ||
        /^projects\/[^/]+\/src\/lib\//.test(file)) {
      scope.backend = true;
      if (file.startsWith("scripts/")) scope.scripts = true;
      if (file.startsWith("capabilities/") || file.startsWith("projects/")) {
        scope.build = true;
        scope.e2e = true;
      }
      continue;
    }
    if (file.startsWith("tools/remote-playwright-mcp/") ||
        file === ".github/workflows/deploy-remote-playwright-mcp.yml" ||
        file === "kit/manifest.json") {
      scope.mcp = true;
      continue;
    }
    if (file === "scripts/create-release-tags.sh") {
      scope.release = true;
      scope.scripts = true;
      continue;
    }
    if (file.startsWith("scripts/")) {
      scope.scripts = true;
      const buildScripts = new Set([
        "scripts/prepare-project-sources.mjs", "scripts/build-capabilities.mjs",
        "scripts/build-project.mjs", "scripts/build-site.sh", "scripts/build-runtime.sh",
        "scripts/build-worker-assets.sh", "scripts/build-preview.sh", "scripts/build-test-site.sh",
        "scripts/create-project.mjs", "scripts/test-independent-project-build.mjs",
        "scripts/validate-workspace.mjs", "scripts/validate-preview-artifact.mjs"
      ]);
      if (buildScripts.has(file)) scope.build = true;
      if (file === "scripts/validate-preview-artifact.mjs" || file === "scripts/build-site.sh") scope.routes = true;
      if (file === "scripts/validate-preview-artifact.mjs") scope.registry = true;
      if (buildScripts.has(file) || file === "scripts/create-release-tags.sh") continue;
      Object.assign(scope, fullValidation());
      continue;
    }
    if (file.startsWith("projects/")) {
      scope.build = true;
      scope.e2e = true;
      scope.registry = true;
      continue;
    }
    if (file.startsWith("capabilities/")) {
      scope.build = true;
      scope.e2e = true;
      scope.registry = true;
      continue;
    }
    if (file.startsWith("platform/")) {
      scope.build = true;
      scope.runtime = true;
      scope.e2e = true;
      continue;
    }
    if (file.startsWith("starter/")) {
      scope.build = true;
      scope.e2e = true;
      continue;
    }
    if (file.startsWith("supabase/")) {
      scope.backend = true;
      continue;
    }
    if (file.startsWith("schemas/")) {
      scope.build = true;
      scope.validation = true;
      continue;
    }
    if (file.startsWith("tests/")) {
      Object.assign(scope, fullValidation());
      continue;
    }
    if (file === "package.json" || file === "wrangler.jsonc" || file === "tsconfig.json") {
      Object.assign(scope, fullValidation());
      continue;
    }
    if (file === "playwright.config.ts") {
      scope.e2e = true;
      continue;
    }

    // New or unclassified source/configuration paths must never silently bypass validation.
    Object.assign(scope, fullValidation());
  }
  return scope;
}

function resolveFiles() {
  const event = process.env.EVENT_NAME;
  if (event === "workflow_dispatch") return { files: [], runAll: true, base: null, head: process.env.HEAD_SHA || null };
  let base, head;
  if (event === "pull_request") {
    base = process.env.PR_BASE_SHA;
    head = process.env.PR_HEAD_SHA;
  } else {
    base = process.env.PUSH_BEFORE_SHA;
    head = process.env.HEAD_SHA;
  }
  if (!base || !head || /^0+$/.test(base)) return { files: [], runAll: true, base: base || null, head: head || null };
  const files = execFileSync("git", ["diff", "--name-only", base, head], { encoding: "utf8" }).split("\n");
  return { files, runAll: false, base, head };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const result = resolveFiles();
  const scope = detectScope(result.files, { runAll: result.runAll });
  scope.base_sha = result.base;
  scope.head_sha = result.head;
  const output = GROUPS.map(group => group + "=" + scope[group] + "\n").join("");
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, output);
  else process.stdout.write(output);
  if (process.env.SCOPE_JSON_PATH) writeFileSync(process.env.SCOPE_JSON_PATH, JSON.stringify(scope) + "\n");
}
