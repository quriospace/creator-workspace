#!/usr/bin/env bash
set -euo pipefail
rm -rf _site
mkdir -p _site
cp index.html _site/
cp -R assets content images shared portfolio _site/
mkdir -p _site/creator
node scripts/write-creator-profile.mjs production _site/creator/profile.json
node scripts/validate-workspace.mjs

node --input-type=module <<'NODE'
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const manifest = JSON.parse(readFileSync("portfolio/portfolio.json", "utf8"));
for (const item of manifest.projects) {
  const destination = path.join("_site", "projects", item.project_id);
  mkdirSync(destination, { recursive: true });
  const prefix = "projects/" + item.project_id + "/";
  const archive = execFileSync("git", ["archive", "--format=tar", item.tag, prefix]);
  execFileSync("tar", ["-x", "-C", destination, "--strip-components=2"], { input: archive });
  const projectConfig = path.join(destination, "vite.config.ts");
  if (existsSync(projectConfig) && existsSync(path.join(destination, "package.json"))) {
    execFileSync("npm", ["install", "--prefix", destination, "--no-package-lock", "--no-audit", "--no-fund"], { stdio: "inherit" });
    const buildDir = path.resolve("_site", ".build", item.project_id);
    const env = { ...process.env, VITE_SUPABASE_APP_ID: item.project_id };
    execFileSync("npm", ["run", "build", "--prefix", destination, "--", "--outDir", buildDir], { stdio: "inherit", env });
    cpSync(path.join(destination, "project.json"), path.join(buildDir, "project.json"));
    rmSync(destination, { recursive: true, force: true });
    mkdirSync(destination, { recursive: true });
    cpSync(buildDir, destination, { recursive: true });
    console.log("Built " + item.project_id + " " + item.version + " from " + item.tag);
  } else {
    console.log("Prepared legacy static project " + item.project_id + " " + item.version + " from " + item.tag);
  }
}
rmSync(path.join("_site", ".build"), { recursive: true, force: true });
NODE
