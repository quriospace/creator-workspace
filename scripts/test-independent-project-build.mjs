#!/usr/bin/env node
import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

const temporary = mkdtempSync(path.join(os.tmpdir(), "creator-independent-app-"));
const application = path.join(temporary, "idea-garden");

function copyApplication(source, destination) {
  cpSync(source, destination, {
    recursive: true,
    filter(entry) {
      const relative = path.relative(source, entry);
      if (!relative) return true;
      return !relative.split(path.sep).some(name =>
        [".git", "node_modules", "dist", ".wrangler"].includes(name) ||
        name.toLowerCase() === ".env" ||
        name.toLowerCase().startsWith(".env.")
      );
    }
  });
}

function sourceFiles(directory) {
  const result = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory() && !["node_modules", "dist", ".git"].includes(entry.name)) result.push(...sourceFiles(file));
    else if (/\.(?:mjs|cjs|js|tsx?|jsonc)$/.test(entry.name)) result.push(file);
  }
  return result;
}

try {
  copyApplication(path.resolve("projects/idea-garden"), application);
  const manifest = JSON.parse(readFileSync(path.join(application, "package.json"), "utf8"));
  assert.equal(manifest.name, "@creator-workspace/idea-garden");
  assert.equal(manifest.creatorPlatform?.lifecycle, "./platform/lifecycle/index.mjs");
  assert.ok(manifest.scripts?.build, "application must own its build command");
  assert.ok(manifest.dependencies?.["@supabase/supabase-js"], "application must declare its Supabase dependency");
  for (const section of ["dependencies", "devDependencies", "optionalDependencies"]) {
    assert.ok(
      !Object.keys(manifest[section] ?? {}).some(name => name.startsWith("@creator-workspace/")),
      "application must not depend on private workspace packages"
    );
  }

  const env = { ...process.env };
  const blockedPrefixes = ["CLOUDFLARE_", "CF_", "SUPABASE_", "GITHUB_", "ACTIONS_", "RUNNER_", "AWS_", "AZURE_", "GOOGLE_", "NPM_", "GIT_", "SSH_"];
  for (const key of Object.keys(env)) {
    if (["NODE_AUTH_TOKEN", "GITHUB_TOKEN", "GH_TOKEN"].includes(key) || blockedPrefixes.some(prefix => key.startsWith(prefix))) delete env[key];
  }
  execFileSync("npm", ["install", "--prefix", application, "--no-audit", "--no-fund"], { env, stdio: "inherit" });
  execFileSync("npm", ["run", "build"], { cwd: application, env, stdio: "inherit" });

  for (const relative of ["dist/index.html", "dist/project.json", "worker/index.ts", "platform/lifecycle/index.mjs"]) {
    assert.ok(existsSync(path.join(application, relative)), "missing independent app file: " + relative);
  }
  for (const file of sourceFiles(application)) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /@creator-workspace\/|(?:from\s+|import\s*\()\s*["'][^"']*(?:capabilities|platform)\//, "application source must not import private kit source: " + file);
  }
  console.log("Independent Idea Garden package build passed without workspace capabilities or platform runtime imports.");
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
