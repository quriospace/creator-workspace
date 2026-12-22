import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const source = file => readFile(path.join(root, file), "utf8");
const workflow = file => source(".github/workflows/" + file);
async function runtimeClosure(relative) {
  const seen = new Set(), pending = [path.resolve(root, relative)], visited = new Set();
  while (pending.length) {
    const directory = pending.pop();
    if (visited.has(directory)) continue;
    visited.add(directory);
    const manifest = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
    for (const [name, spec] of Object.entries(manifest.dependencies || {})) {
      seen.add(name);
      if (typeof spec === "string" && spec.startsWith("file:")) pending.push(path.resolve(directory, spec.slice(5)));
    }
  }
  return seen;
}

test("Preview requires the exact required-tier package check and exercises the PR platform/provider with Development-only credentials", async () => {
  const entry = await workflow("deploy-app-preview.yml");
  const shared = await workflow("run-deploy-app.yml");
  const build = shared.slice(shared.indexOf("  preview-build:"), shared.indexOf("  preview-deploy:"));
  const deploy = shared.slice(shared.indexOf("  preview-deploy:"), shared.indexOf("  production:"));
  assert.ok(entry.includes('latestCheck("Package validation: required tier")'));
  assert.ok(entry.includes('latestCheck("Package manifest validation")'));
  assert.ok(entry.includes("Validated PR base SHA"));
  assert.ok(entry.includes('core.setOutput("base_sha",validatedBase)'));
  assert.ok(entry.includes('core.setOutput("application",appId)'));
  assert.ok(entry.includes("application: ${{ needs.authorize.outputs.application }}"));
  assert.ok(entry.includes("source_ref: ${{ needs.authorize.outputs.merge_sha }}"));
  assert.match(build, /ref: \$\{\{ inputs\.source_ref \}\}/);
  assert.doesNotMatch(build, /secrets\./);
  assert.ok(deploy.includes("ref: ${{ inputs.source_ref }}"));
  assert.ok(deploy.includes("cloudflare-app-preview-${{ inputs.application }}"));
  assert.ok(deploy.includes("Deploy PR platform, provider and application code to isolated Development"));
  assert.ok(build.includes("workflow deploy --stage prepare"));
  assert.ok(deploy.includes('node packages/platform/cli/bin/cw.mjs workflow deploy --stage deploy --app "$APP_PATH" --profile preview'));
  assert.ok(deploy.includes("Verify deployed PR revision while retaining the Preview lock"));
  assert.ok(deploy.includes('node packages/platform/cli/bin/cw.mjs workflow deploy --stage verify --app "$APP_PATH" --profile preview'));
  assert.ok(!deploy.includes("github.event.repository.default_branch"));
  assert.ok(!deploy.includes("TRUSTED_APP_PATH"));
  assert.ok(!deploy.includes("--trusted-app"));
  assert.ok(!shared.includes("  preview-live-test:"));
  const deployment = await source("packages/platform/deployment/src/deployment.mjs");
  const cli = await source("packages/platform/cli/bin/cw.mjs");
  assert.match(deployment, /resolveProfile\(app\.contract, profile\)/);
  assert.match(deployment, /createRequire\(app\.manifestPath\)/);
  assert.match(deployment, /createDeploymentProvider\(\{ applicationDirectory: app\.root \}\)/);
  assert.doesNotMatch(deployment, /trustedApplicationDirectory|const trusted =/);
  assert.doesNotMatch(cli, /trusted-app/);
  const credentialed = deploy.slice(deploy.indexOf("      - name: Deploy PR platform, provider and application code"));
  assert.match(credentialed, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.doesNotMatch(deploy.slice(0, deploy.indexOf("      - name: Deploy PR platform, provider and application code")), /secrets\./);
});
test("Preview resources and Identity Hub cookies are isolated from Production", async () => {
  const identity = JSON.parse(await source("packages/apps/identity-hub/package.json"));
  const identityPreview = JSON.parse(await source("packages/apps/identity-hub/wrangler.preview.jsonc"));
  const identityProduction = JSON.parse(await source("packages/apps/identity-hub/wrangler.jsonc"));
  const garden = JSON.parse(await source("packages/apps/idea-garden/package.json"));
  const gardenPreview = JSON.parse(await source("packages/apps/idea-garden/wrangler.preview.jsonc"));
  const gardenProduction = JSON.parse(await source("packages/apps/idea-garden/wrangler.jsonc"));
  assert.notEqual(identityPreview.name, identityProduction.name);
  assert.notEqual(gardenPreview.name, gardenProduction.name);
  assert.equal(gardenPreview.services.find(item => item.binding === "IDENTITY_HUB").service, identityPreview.name);
  assert.equal(gardenProduction.services.find(item => item.binding === "IDENTITY_HUB").service, identityProduction.name);
  assert.ok(identity.creatorWorkspace.deployment.profiles.preview.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(garden.creatorWorkspace.deployment.profiles.preview.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
  assert.ok(!identity.creatorWorkspace.deployment.profiles.production.runtimeBindings.variables.includes("IDENTITY_COOKIE_NAME"));
});

test("Production entry point stays on the exact main revision and uses the protected Production job", async () => {
  const entry = await workflow("deploy-app-production.yml");
  const shared = await workflow("run-deploy-app.yml");
  const production = shared.slice(shared.indexOf("  production:"), shared.length);
  assert.match(entry, /github\.ref == 'refs\/heads\/main'/);
  assert.match(entry, /profile: production/);
  assert.match(entry, /source_ref: \$\{\{ github\.sha \}\}/);
  assert.doesNotMatch(entry, /trusted_ref/);
  assert.match(production, /environment: Production/);
  assert.match(production, /inputs\.profile == 'production' && inputs\.confirm_production/);
  assert.match(production, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(production, /Deploy selected Production application/);
  assert.match(entry, /Main validation/);
  assert.match(entry, /Package manifest validation/);
  assert.match(production, /Main validation/);
  assert.doesNotMatch(production, /source-tree|trusted_ref/);
});

test("Preview and Production migrations have fixed entry points and share one executor", async () => {
  const executor = await workflow("run-migrate-app.yml");
  const preview = await workflow("migrate-app-preview.yml");
  const production = await workflow("migrate-app-production.yml");
  const registry = await source("packages/platform/registry/src/registry.mjs");
  const browserPackage = JSON.parse(await source("packages/tools/browser-mcp/package.json"));
  assert.ok(browserPackage.creatorWorkspaceValidation.watch.includes(".github/workflows/run-deploy-browser-mcp.yml"));
  assert.match(executor, /workflow_call:/);
  assert.match(executor, /Main validation/);
  assert.match(executor, /PROFILE/);
  assert.ok(executor.includes('process.env.PROFILE==="production"?["Main validation","Package manifest validation"]:["Package manifest validation"]'));
  assert.match(executor, /--require-migrations/);
  assert.match(executor, /inputs\.confirmation == 'PLAN'/);
  assert.match(executor, /inputs\.confirmation == 'MIGRATE'/);
  assert.match(executor, /environment: \$\{\{ inputs\.profile == 'preview' && 'Development' \|\| 'Production' \}\}/);
  assert.match(preview, /profile: preview/);
  assert.match(production, /profile: production/);
  const previewInputs = preview.slice(preview.indexOf("    inputs:"), preview.indexOf("permissions:"));
  const productionInputs = production.slice(production.indexOf("    inputs:"), production.indexOf("permissions:"));
  assert.doesNotMatch(previewInputs, /profile:/);
  assert.doesNotMatch(productionInputs, /profile:/);
  assert.match(executor, /apps resolve --app "\$APP_SELECTOR" --require-migrations/);
  assert.match(registry, /resolveApplication/);
});

test("application installs follow only the selected package dependency graph", async () => {
  for (const file of ["run-deploy-app.yml", "run-migrate-app.yml"]) {
    const content = await workflow(file);
    assert.match(content, /npm install --prefix "\$APP_PATH"/);
    assert.doesNotMatch(content, /for provider in cloudflare-deployment/);
    assert.doesNotMatch(content, /for package in contracts build deployment testing migrations cli/);
  }
});

test("runtime composes declared capability and provider packages for Idea Garden", async () => {
  const runtime = await source("packages/runtime/src/manifest-runtime.mjs");
  const worker = await source("packages/apps/idea-garden/worker/index.mjs");
  const app = JSON.parse(await source("packages/apps/idea-garden/package.json"));
  assert.match(runtime, /createRuntimeServices/);
  assert.match(runtime, /services do not match metadata/);
  assert.match(worker, /createCapabilityRuntimeFromManifest/);
  assert.doesNotMatch(worker, /validateRuntimeProvider|createCloudflareAIProvider|createSiteverifyHostService/);
  assert.equal(Object.keys(app.creatorWorkspace.runtime.providers).length, 3);
  for (const path of ["packages/providers/cloudflare-turnstile/package.json", "packages/providers/cloudflare-ai/package.json", "packages/providers/supabase-data/package.json"]) {
    const provider = JSON.parse(await source(path));
    assert.equal(provider.creatorWorkspaceProvider.contractVersion, 2);
    assert.ok(provider.creatorWorkspaceProvider.runtime.provides.length > 0);
  }
});

test("artifact manifests bind identity, revision and hashes and are verified before deployment", async () => {
  const build = await source("packages/platform/build/src/build.mjs");
  const deployment = await source("packages/platform/deployment/src/deployment.mjs");
  assert.match(build, /writeArtifactManifest/);
  assert.match(build, /sha256/);
  assert.match(build, /sourceCommit/);
  assert.match(deployment, /verifyArtifactManifest/);
});

test("operation journal records start and terminal state and CLI writes structured failures", async () => {
  const contracts = await source("packages/platform/contracts/src/operations.mjs");
  const entrypoint = await source("packages/platform/cli/bin/cw.mjs");
  const operations = await source("packages/platform/cli/src/commands/operations.mjs");
  const main = await source("packages/platform/cli/src/main.mjs");
  const applications = await source("packages/platform/cli/src/commands/applications.mjs");
  assert.match(contracts, /appendOperationEvent/);
  assert.match(operations, /import path from "node:path"/);
  assert.match(applications, /import \{ appendFile \} from "node:fs\/promises"/);
  assert.match(operations, /status: "started"/);
  assert.match(operations, /status: "failure"/);
  assert.match(main, /status: "failure",\s+startedAt/);
  assert.match(entrypoint, /runCli/);
  assert.doesNotMatch(entrypoint, /appendOperationEvent|runApplicationWorkflow|buildApplication/);
});

test("migration connectivity errors include actionable Supabase pooler guidance", async () => {
  const provider = await source("packages/providers/supabase-migrations/src/migrations.mjs");
  const platform = await source("packages/platform/migrations/src/migrations.mjs");
  assert.match(provider, /Session pooler connection string/);
  assert.match(platform, /DATA_DATABASE_URL/);
});

test("application installs bootstrap all transitive local file dependency packages", async () => {
  const installer = await source("packages/platform/cli/scripts/install-local-dependencies.mjs");
  assert.match(installer, /manifest\.dependencies/);
  assert.match(installer, /manifest\.devDependencies/);
  assert.match(installer, /startsWith\("file:"\)/);
  assert.match(installer, /spawnSync\("npm"/);
  for (const file of ["packages/apps/idea-garden/package.json", "packages/apps/identity-hub/package.json"]) {
    const manifest = JSON.parse(await source(file));
    assert.equal(manifest.scripts.postinstall, "node ../../platform/cli/scripts/install-local-dependencies.mjs .");
  }
});

test("application runtime dependency graphs remain isolated", async () => {
  const identity = JSON.parse(await source("packages/apps/identity-hub/package.json"));
  const garden = JSON.parse(await source("packages/apps/idea-garden/package.json"));
  const identityRuntime = await runtimeClosure("packages/apps/identity-hub");
  const gardenRuntime = await runtimeClosure("packages/apps/idea-garden");
  assert.ok(identityRuntime.has("@creator-workspace/provider-supabase-identity"));
  assert.ok(!identityRuntime.has("@creator-workspace/provider-supabase-data"));
  assert.ok(!identityRuntime.has("@creator-workspace/provider-cloudflare-ai"));
  assert.ok(!identityRuntime.has("@creator-workspace/provider-supabase-migrations"));
  assert.ok(gardenRuntime.has("@creator-workspace/provider-supabase-data"));
  assert.ok(!gardenRuntime.has("@creator-workspace/provider-supabase-migrations"));
  assert.ok(!gardenRuntime.has("@creator-workspace/provider-supabase-identity"));
  assert.ok(garden.devDependencies["@creator-workspace/provider-supabase-migrations"]);
});

test("migration semantics live in platform and PostgreSQL mechanics live in provider", async () => {
  const platform = await source("packages/platform/migrations/src/migrations.mjs");
  const provider = await source("packages/providers/supabase-migrations/src/migrations.mjs");
  assert.match(platform, /discoverMigrations/);
  assert.match(platform, /createHash/);
  assert.match(platform, /provider\.withLock/);
  assert.match(provider, /pg_advisory_lock/);
  assert.match(provider, /applyMigration/);
  assert.doesNotMatch(provider, /MIGRATION_PATTERN|createHash|readdir/);
});

test("package validation declarations and workflow syntax remain checked", async () => {
 const validation=await workflow("validate-workspace.yml");
 assert.match(validation,/actionlint/);assert.ok(validation.includes(".github/workflows/deploy-browser-mcp-development.yml"));assert.match(validation,/--contracts-only/);assert.match(validation,/--package/);assert.match(validation,/workflow_dispatch/);assert.match(validation,/package_id/);
});

test("package validation is split between registry discovery and orchestration execution", async () => {
  const registry = await source("packages/platform/registry/src/registry.mjs");
  const engine = await source("packages/platform/orchestration/src/package-validation.mjs");
  const cli = await source("packages/platform/cli/bin/cw.mjs");
  const validationCommand = await source("packages/platform/cli/src/commands/validation.mjs");
  const orchestrationIndex = await source("packages/platform/orchestration/src/index.mjs");
  const orchestrationModule = await source("packages/platform/orchestration/src/orchestration.mjs");
  const cliParser = await source("packages/platform/cli/src/cli.mjs");
  const packageWorkflow = await workflow("validate-workspace.yml");
  const legacy = packageWorkflow;
  assert.match(registry, /discoverValidationPackages/);
  assert.match(registry, /selectAffectedValidationPackages/);
  assert.match(registry, /file:/);
  assert.match(engine, /discoverValidationPackages/);
  assert.match(engine, /selectAffectedValidationPackages/);
  assert.match(engine, /spawnSync/);
  assert.match(validationCommand, /validatePackages/);
  assert.match(orchestrationIndex, /validatePackages/);
  assert.doesNotMatch(orchestrationModule, /validatePackages/);
  assert.match(cliParser, /validate: mode === "packages"/);
  assert.match(cli, /runCli/);
  assert.doesNotMatch(cli, /validatePackages|runApplicationWorkflow|buildApplication/);
  assert.doesNotMatch(cli, /packages\/platform\/orchestration\/src\/package-validation/);
  assert.doesNotMatch(cli, /scripts\/validate-packages/);
  assert.match(packageWorkflow, /--package/);
  assert.match(packageWorkflow, /package_id/);
  assert.match(packageWorkflow, /all_packages/);
  assert.match(packageWorkflow, /--all-packages/);
  assert.match(packageWorkflow, /allPackagesInput/);
  assert.match(packageWorkflow, /runAll=allPackagesInput===true\|\|allPackagesInput===\"true\"/);
  assert.match(legacy, /issue_comment:/);
  assert.ok(legacy.includes("/validate-workspace"));
  assert.ok(packageWorkflow.includes("/validate-workspace"));
  assert.ok(packageWorkflow.includes("/validate-package"));
});

test("registry, operation packages and orchestration have one-way dependencies", async () => {
  const registry = await source("packages/platform/registry/src/registry.mjs");
  const orchestration = await source("packages/platform/orchestration/src/orchestration.mjs");
  assert.match(registry, /discoverApplications/);
  assert.match(registry, /resolveApplication/);
  assert.doesNotMatch(registry, /platform-(?:build|testing|deployment|migrations|orchestration)/);
  assert.match(orchestration, /planWorkflowStages/);
  assert.match(orchestration, /prepare: Object.freeze\(\["test", "build"\]\)/);
  assert.match(orchestration, /verify: Object.freeze\(\["test:live"\]\)/);
  for (const name of ["build", "testing", "deployment", "migrations"]) {
    const manifest = JSON.parse(await source("packages/platform/" + name + "/package.json"));
    assert.ok(!Object.keys(manifest.dependencies || {}).some(dependency => dependency.includes("platform-registry") || dependency.includes("platform-orchestration") || dependency.includes("platform-cli")));
  }
  const entrypoint = await source("packages/platform/cli/bin/cw.mjs");
  const operations = await source("packages/platform/cli/src/commands/operations.mjs");
  assert.match(entrypoint, /runCli/);
  assert.match(operations, /runApplicationWorkflow/);
  assert.match(operations, /buildApplication/);
  assert.doesNotMatch(entrypoint, /runWorkspaceOperation|runApplicationWorkflow|buildApplication/);
});

test("GitHub delegates application sequencing to shared workflow stages", async () => {
  const shared = await workflow("run-deploy-app.yml");
  const migration = await workflow("run-migrate-app.yml");
  assert.match(shared, /workflow deploy --stage prepare/);
  assert.match(shared, /workflow deploy --stage deploy/);
  assert.match(shared, /workflow deploy --stage verify/);
  assert.match(migration, /workflow migrate "\$MIGRATION_OPERATION"/);
  assert.doesNotMatch(shared, /cw\.mjs (?:test|build|deploy|test:live) --app/);
  assert.doesNotMatch(migration, /\.github\/scripts\/resolve-app/);
});


test("package workflow display names are human-readable and Browser MCP is explicitly Development", async () => {
  const expected = {"validate-workspace.yml":"Validate workspace","deploy-app-preview.yml":"Deploy app preview","deploy-app-production.yml":"Deploy app production","run-deploy-app.yml":"Run deploy app","run-migrate-app.yml":"Run migrate app","migrate-app-preview.yml":"Migrate app preview","migrate-app-production.yml":"Migrate app production","deploy-browser-mcp-development.yml":"Deploy browser MCP development","deploy-browser-mcp-preview.yml":"Deploy browser MCP preview","run-deploy-browser-mcp.yml":"Run browser MCP","cleanup-browser-mcp-preview.yml":"Cleanup browser MCP preview"};
  for (const [file,label] of Object.entries(expected)) assert.equal((await workflow(file)).split(/\r?\n/,1)[0], "name: "+label, file+" display name");
  const development=await workflow("deploy-browser-mcp-development.yml");
  assert.match(development,/confirm_development/);assert.doesNotMatch(development,/confirm_production/);
});


test("Browser MCP entry points authorize fixed profiles and share one trusted executor", async () => {
  const development = await workflow("deploy-browser-mcp-development.yml");
  const preview = await workflow("deploy-browser-mcp-preview.yml");
  const executor = await workflow("run-deploy-browser-mcp.yml");
  assert.match(development, /workflow_dispatch:/);
  assert.match(development, /confirm_development/);
  assert.match(development, /uses: \.\/\.github\/workflows\/run-deploy-browser-mcp\.yml/);
  assert.match(development, /checks: read/);
  assert.match(development, /pull-requests: read/);
  assert.match(development, /profile: development/);
  assert.match(development, /source_ref: \$\{\{ github\.sha \}\}/);
  assert.match(development, /deployment_ref: \$\{\{ github\.sha \}\}/);
  assert.doesNotMatch(development, /environment: Development|wrangler deploy|prepare-preview-config/);
  assert.match(preview, /issue_comment:/);
  assert.match(preview, /author_association/);
  assert.match(preview, /Package validation: required tier/);
  assert.match(preview, /Package manifest validation/);
  assert.match(preview, /merge_sha/);
  assert.match(preview, /uses: \.\/\.github\/workflows\/run-deploy-browser-mcp\.yml/);
  assert.match(preview, /profile: preview/);
  assert.match(preview, /source_ref: \$\{\{ needs\.authorize\.outputs\.merge_sha \}\}/);
  assert.match(preview, /deployment_ref: main/);
  assert.match(preview, /fromJSON\(needs\.authorize\.outputs\.pr_number\)/);
  assert.doesNotMatch(preview, /environment: Development|wrangler deploy|prepare-preview-config/);
  assert.match(executor, /workflow_call:/);
  assert.match(executor, /ref: \$\{\{ inputs\.source_ref \}\}/);
  assert.match(executor, /ref: \$\{\{ inputs\.deployment_ref \}\}/);
  assert.match(executor, /environment: Development/);
  assert.match(executor, /BROWSER_MCP_ALLOWED_DOMAINS/);
  assert.match(executor, /inputs\.profile == 'preview'/);
  assert.match(executor, /inputs\.profile == 'development' && inputs\.confirm_development != true/);
  assert.match(executor, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(executor, /deploy --config/);
  assert.match(executor, /Recheck exact PR revision before deployment/);
  assert.match(executor, /PR_NUMBER/);
  assert.match(executor, /checks\.listForRef/);
  assert.match(executor, /browser-mcp-\$\{\{ inputs\.profile \}\}-\$\{\{ github\.run_id \}\}/);
});


 
test("package public index files are consistent named re-export barrels", async () => {
  const entrypoints = [
    "packages/capabilities/ai/src/index.mjs",
    "packages/capabilities/data/src/index.mjs",
    "packages/capabilities/idea-tags/src/index.mjs",
    "packages/capabilities/identity/src/index.mjs",
    "packages/capabilities/turnstile/src/index.mjs",
    "packages/platform/build/src/index.mjs",
    "packages/platform/cli/src/index.mjs",
    "packages/platform/contracts/src/index.mjs",
    "packages/platform/deployment/src/index.mjs",
    "packages/platform/migrations/src/index.mjs",
    "packages/platform/orchestration/src/index.mjs",
    "packages/platform/registry/src/index.mjs",
    "packages/platform/testing/src/index.mjs",
    "packages/providers/cloudflare-ai/src/index.mjs",
    "packages/providers/cloudflare-deployment/src/index.mjs",
    "packages/providers/cloudflare-turnstile/src/index.mjs",
    "packages/providers/supabase-data/src/index.mjs",
    "packages/providers/supabase-identity/src/index.mjs",
    "packages/providers/supabase-migrations/src/index.mjs",
    "packages/runtime/src/index.mjs"
  ];
  for (const file of entrypoints) {
    const lines = (await source(file)).trim().split(/\r?\n/);
    assert.ok(lines.length > 0, file + " must expose a public API.");
    for (const line of lines) {
      assert.match(line, /^export \{ [^}]+ \} from "\.\/[^"]+\.mjs";$/, file + " must contain only formatted named re-exports.");
    }
  }
});

test("every package-platform workflow step has a descriptive name", async () => {
  const files = [
    "cleanup-browser-mcp-preview.yml",
    "deploy-app-preview.yml",
    "deploy-app-production.yml",
    "deploy-browser-mcp-development.yml",
    "deploy-browser-mcp-preview.yml",
    "migrate-app-preview.yml",
    "migrate-app-production.yml",
    "run-deploy-app.yml",
    "run-deploy-browser-mcp.yml",
    "run-migrate-app.yml",
    "validate-workspace.yml"
  ];
  for (const file of files) {
    const lines = (await workflow(file)).split(/\r?\n/);
    for (let index = 0; index < lines.length; index += 1) {
      if (!/^      - /.test(lines[index])) continue;
      const next = lines.findIndex((line, offset) => offset > index && /^      - /.test(line));
      const block = lines.slice(index, next < 0 ? lines.length : next);
      const named = /^      - name:/.test(lines[index]) || block.slice(1).some(line => /^        name:/.test(line));
      assert.ok(named, file + ":" + (index + 1) + " has an unnamed workflow step: " + lines[index].trim());
    }
  }
});


test("package validation jobs and check names distinguish automatic manifest checks from requested runs", async () => {
  const validation = await workflow("validate-workspace.yml");
  assert.ok(validation.includes("package-manifest-validation:\n    name: Validate package manifests"));
  assert.match(validation, /pull_request:\n    types: \[opened, synchronize, reopened, ready_for_review\]/);
  assert.match(validation, /push:\n    branches: \[main\]/);
  assert.match(validation, /name:"Package manifest validation"/);
  assert.match(validation, /  validate:\n    name: Run requested package validation/);
  assert.match(validation, /validation_mode:/);
  assert.match(validation, /validationMode==="workspace"/);
  assert.match(validation, /SUPPORTED/);
  assert.match(validation, /workflow_dispatch.*inputs\.pr_number/s);
  assert.match(validation, /context\.payload\.inputs\?\.pr_number/);
  assert.match(validation, /default: all/);
  assert.match(validation, /variant=context\.payload\.inputs\?\.variant\|\|"all"/);
  assert.doesNotMatch(validation, /target_sha/);
  assert.match(validation, /SCOPE" = "changed"/);
  assert.match(validation, /name:"Package manifest validation"/);
  assert.doesNotMatch(validation, /package-contracts|Package contract validation/);
});


test("requested package validation uses descriptive tier and package check names", async () => {
  const validation = await workflow("validate-workspace.yml");
  assert.ok(validation.includes('variant==="must"?"Package validation: required tier"'));
  assert.ok(validation.includes('variant==="browser"?"Package validation: browser tier"'));
  assert.ok(validation.includes('"Package validation: "+packageId+(includeDependents?" + dependents":" (selected only)")'));
  assert.match(validation, /fullWorkspace=workspaceCommand&&/);
  assert.match(validation, /"PR validation"/);
  assert.match(validation, /"Main validation"/);
});
