#!/usr/bin/env bash
set -euo pipefail

node scripts/validate-workspace.mjs
rm -rf _preview
mkdir -p _preview/projects _preview/shared _preview/assets _preview/portfolio _preview/creator

cp -R shared/. _preview/shared/
cp -R assets/. _preview/assets/
cp index.html _preview/index.html
node scripts/write-creator-profile.mjs preview _preview/creator/profile.json

node --input-type=module <<'NODE'
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const registry = JSON.parse(readFileSync("projects/index.json", "utf8"));
const previewProjects = [];
const blocked = new Set([".git", "node_modules", ".wrangler", ".dev.vars", ".npmrc", ".netrc", ".aws", ".ssh", ".ds_store", "thumbs.db", "id_rsa", "id_ed25519", "credentials", "credentials.json", "secrets.json", "token.json"]);
function isBlocked(part) {
  const lower = part.toLowerCase();
  return blocked.has(lower) || lower === ".env" || lower.startsWith(".env.") || /\.(pem|key|p12|pfx)$/i.test(part);
}
function safeCopy(source, destination) {
  cpSync(source, destination, {
    recursive: true,
    filter: entry => {
      const relative = path.relative(source, entry);
      if (!relative) return true;
      const info = lstatSync(entry);
      if (info.isSymbolicLink()) {
        throw new Error("Symbolic links are not allowed in Preview project sources: " + entry);
      }
      return relative.split(path.sep).every(part => !isBlocked(part));
    }
  });
}

for (const entry of registry.projects) {
  const id = entry.id;
  const projectDir = path.resolve("projects", id);
  const metadata = JSON.parse(readFileSync(path.join(projectDir, "project.json"), "utf8"));
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "creator-preview-"));
  const source = path.join(tempRoot, "project");
  const destination = path.resolve("_preview", "projects", id);
  mkdirSync(destination, { recursive: true });

  try {
    // Preview the exact proposed PR source, including unreleased and demo projects.
    // Production remains governed separately by immutable release tags and portfolio/portfolio.json.
    safeCopy(projectDir, source);
    const isViteProject =
      existsSync(path.join(source, "package.json")) &&
      existsSync(path.join(source, "vite.config.ts"));

    if (isViteProject) {
      // Only public Development backend settings may reach the PR-controlled Vite build.
      // Never pass production settings, provider secrets or creator profile values.
      execFileSync("npm", ["install", "--prefix", source, "--no-package-lock", "--no-audit", "--no-fund"], { stdio: "inherit" });
      const buildEnv = { ...process.env, VITE_SUPABASE_APP_ID: id };
      for (const key of Object.keys(buildEnv)) {
        if (key.startsWith("CREATOR_") || key.startsWith("VITE_")) delete buildEnv[key];
      }
      delete buildEnv.CLOUDFLARE_API_TOKEN;
      for (const key of ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_TURNSTILE_SITE_KEY"]) {
        if (process.env[key]) buildEnv[key] = process.env[key];
      }
      buildEnv.VITE_SUPABASE_APP_ID = id;
      execFileSync("npm", ["run", "build", "--prefix", source, "--", "--outDir", destination], {
        stdio: "inherit",
        env: buildEnv
      });
      cpSync(path.join(source, "project.json"), path.join(destination, "project.json"));
    } else {
      safeCopy(source, destination);
    }

    previewProjects.push({
      project_id: id,
      version: metadata.current_version,
      tag: "project/" + id + "/v" + metadata.current_version,
      title: metadata.title || entry.title || id,
      summary: metadata.summary || "A project in progress.",
      category: metadata.category || "experiment",
      featured: false
    });
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

for (const folder of ["content", "images"]) {
  if (existsSync(folder)) safeCopy(path.resolve(folder), path.resolve("_preview", folder));
}

writeFileSync(
  "_preview/portfolio/portfolio.json",
  JSON.stringify({ schema_version: 1, projects: previewProjects }, null, 2) + "\n"
);

rmSync("_site", { recursive: true, force: true });
cpSync("_preview", "_site", { recursive: true });
NODE

node scripts/validate-preview-artifact.mjs _site
