#!/usr/bin/env bash
set -euo pipefail

node scripts/validate-workspace.mjs
rm -rf _preview
mkdir -p _preview/projects _preview/shared _preview/assets _preview/portfolio _preview/creator

cp -R shared/. _preview/shared/
cp -R assets/. _preview/assets/
cp index.html _preview/index.html
cp portfolio/portfolio.json _preview/portfolio/portfolio.json
node scripts/write-creator-profile.mjs preview _preview/creator/profile.json

node --input-type=module <<'NODE'
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const manifest = JSON.parse(readFileSync("portfolio/portfolio.json", "utf8"));
const blocked = new Set([".git", "node_modules", ".wrangler", ".dev.vars", ".npmrc", ".netrc", ".aws", ".ssh", ".ds_store", "thumbs.db", "id_rsa", "id_ed25519", "credentials", "credentials.json", "secrets.json", "token.json"]);
function isBlocked(part) {
  const lower = part.toLowerCase();
  return blocked.has(lower) || lower === ".env" || lower.startsWith(".env.") || /\\.(pem|key|p12|pfx)$/i.test(part);
}
function sanitizeExtractedSource(directory) {
  for (const name of readdirSync(directory)) {
    const absolute = path.join(directory, name);
    if (isBlocked(name)) {
      rmSync(absolute, { recursive: true, force: true });
      continue;
    }
    if (lstatSync(absolute).isSymbolicLink()) throw new Error("Symbolic links are not allowed in Preview project sources: " + absolute);
    if (lstatSync(absolute).isDirectory()) sanitizeExtractedSource(absolute);
  }
}
function safeCopy(source, destination) {
  cpSync(source, destination, {
    recursive: true,
    filter: entry => {
      const relative = path.relative(source, entry);
      if (!relative) return true;
      return relative.split(path.sep).every(part => {
        const lower = part.toLowerCase();
        return !blocked.has(lower) &&
          lower !== ".env" &&
          !lower.startsWith(".env.") &&
          !/\.(pem|key|p12|pfx)$/i.test(part);
      });
    }
  });
}

for (const folder of ["content", "images"]) {
  if (existsSync(folder)) safeCopy(path.resolve(folder), path.resolve("_preview", folder));
}

for (const item of manifest.projects) {
  const id = item.project_id;
  const tempRoot = mkdtempSync(path.join(os.tmpdir(), "creator-preview-"));
  const source = path.join(tempRoot, "project");
  const destination = path.resolve("_preview", "projects", id);
  mkdirSync(destination, { recursive: true });

  try {
    const tagHasProject = spawnSync(
      "git",
      ["cat-file", "-e", item.tag + ":projects/" + id + "/index.html"],
      { stdio: "ignore" }
    ).status === 0;

    if (tagHasProject) {
      mkdirSync(source, { recursive: true });
      const archive = execFileSync("git", ["archive", "--format=tar", item.tag, "projects/" + id]);
      execFileSync("tar", ["-x", "-C", source, "--strip-components=2"], { input: archive });
      sanitizeExtractedSource(source);
      console.log("Using published release " + item.tag + " for Preview.");
    } else {
      // A new publish request has no immutable tag until the reviewed merge
      // reaches main. Use the exact PR merge-commit project files in that case.
      safeCopy(path.resolve("projects", id), source);
      console.log("Using proposed PR project files for " + id + " v" + item.version + ".");
    }

    const isViteProject =
      existsSync(path.join(source, "package.json")) &&
      existsSync(path.join(source, "vite.config.ts"));

    if (isViteProject) {
      execFileSync(
        "npm",
        ["install", "--prefix", source, "--no-package-lock", "--no-audit", "--no-fund"],
        { stdio: "inherit" }
      );
      const buildEnv = { ...process.env, VITE_SUPABASE_APP_ID: id };
      for (const key of Object.keys(buildEnv)) {
        if (key.startsWith("CREATOR_")) delete buildEnv[key];
      }
      delete buildEnv.CLOUDFLARE_API_TOKEN;
      delete buildEnv.VITE_SUPABASE_URL;
      delete buildEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
      delete buildEnv.VITE_TURNSTILE_SITE_KEY;
      execFileSync(
        "npm",
        ["run", "build", "--prefix", source, "--", "--outDir", destination],
        { stdio: "inherit", env: buildEnv }
      );
      cpSync(path.join(source, "project.json"), path.join(destination, "project.json"));
    } else {
      safeCopy(source, destination);
    }
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
}

rmSync("_site", { recursive: true, force: true });
cpSync("_preview", "_site", { recursive: true });
NODE

node scripts/validate-preview-artifact.mjs _site
