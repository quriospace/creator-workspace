#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, lstatSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

const mode = process.argv[2] ?? "preview";
if (!["preview", "production"].includes(mode)) throw new Error("Usage: node scripts/build-project.mjs <preview|production>");
const registry = JSON.parse(readFileSync(mode === "preview" ? "projects/index.json" : "portfolio/portfolio.json", "utf8"));
const selected = mode === "preview" ? registry.projects.map(item => ({ id: item.id })) : registry.projects.map(item => ({ id: item.project_id, tag: item.tag }));
const runtimeRoot = path.resolve("_build/projects");
const publicRoot = path.resolve(mode === "preview" ? "_preview/projects" : "_site/projects");
rmSync("_build", { recursive: true, force: true });
rmSync(publicRoot, { recursive: true, force: true });
mkdirSync(runtimeRoot, { recursive: true });
mkdirSync(publicRoot, { recursive: true });

const blockedDirectories = new Set([".git", "node_modules", "dist", ".wrangler", ".dev.vars", ".npmrc", ".netrc", ".aws", ".ssh", ".ds_store", "thumbs.db", "credentials", "credentials.json", "secrets.json", "token.json"]);

function isExcluded(name) {
  const lower = name.toLowerCase();
  return blockedDirectories.has(lower) || lower === ".env" || lower.startsWith(".env.") || [".pem", ".key", ".p12", ".pfx"].some(extension => lower.endsWith(extension));
}

function validateSource(directory) {
  for (const name of readdirSync(directory)) {
    if (isExcluded(name)) continue;
    const entry = path.join(directory, name);
    const stat = lstatSync(entry);
    if (stat.isSymbolicLink()) throw new Error("Project source must not contain symlinks: " + entry);
    if (stat.isDirectory()) validateSource(entry);
  }
}

function copySource(source, destination) {
  validateSource(source);
  cpSync(source, destination, { recursive: true, filter(entry) {
    const relative = path.relative(source, entry);
    if (!relative) return true;
    return !relative.split(path.sep).some(isExcluded);
  }});
}

for (const item of selected) {
  const temp = mkdtempSync(path.join(os.tmpdir(), "creator-project-"));
  const source = path.join(temp, item.id);
  try {
    mkdirSync(source, { recursive: true });
    if (mode === "preview") copySource(path.resolve("projects", item.id), source);
    else {
      const archive = execFileSync("git", ["archive", "--format=tar", item.tag, "projects/" + item.id + "/"]);
      execFileSync("tar", ["-x", "-C", source, "--strip-components=2"], { input: archive });
      validateSource(source);
    }
    const manifestFile = path.join(source, "project.json");
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
    if (manifest.id !== item.id) throw new Error("Project ID mismatch: " + item.id);

    const packageFile = path.join(source, "package.json");
    if (existsSync(packageFile)) {
      const pkg = JSON.parse(readFileSync(packageFile, "utf8"));
      for (const capabilityId of manifest.capabilities ?? []) {
        const capabilityRoot = path.resolve("capabilities", capabilityId);
        const capability = JSON.parse(readFileSync(path.join(capabilityRoot, "capability.json"), "utf8"));
        if (capability.client_package) {
          if (!pkg.dependencies?.[capability.client_package]) throw new Error(item.id + " must declare " + capability.client_package);
          pkg.dependencies[capability.client_package] = "file:" + capabilityRoot;
        }
      }
      writeFileSync(packageFile, JSON.stringify(pkg, null, 2) + "\n");
      const env = { ...process.env, VITE_SUPABASE_APP_ID: item.id };
      for (const key of ["CLOUDFLARE_API_TOKEN", "CF_API_TOKEN", "CLOUDFLARE_API_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) delete env[key];
      if (mode === "preview") {
        for (const key of Object.keys(env)) if (key.startsWith("CREATOR_") || key.startsWith("VITE_")) delete env[key];
        for (const key of ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "VITE_TURNSTILE_SITE_KEY"]) if (process.env[key]) env[key] = process.env[key];
        env.VITE_SUPABASE_APP_ID = item.id;
      }
      execFileSync("npm", ["install", "--prefix", source, "--no-package-lock", "--no-audit", "--no-fund"], { env, stdio: "inherit" });
      execFileSync("npm", ["run", "build"], { cwd: source, env, stdio: "inherit" });
    } else {
      const dist = path.join(source, "dist");
      mkdirSync(dist, { recursive: true });
      for (const entry of readdirSync(source)) if (!["project.json", "README.md", "PROGRESS.md", "CHANGELOG.md", "server"].includes(entry)) cpSync(path.join(source, entry), path.join(dist, entry), { recursive: true });
    }

    const dist = path.join(source, "dist");
    if (!existsSync(path.join(dist, "project.json"))) cpSync(manifestFile, path.join(dist, "project.json"));
    if (!existsSync(path.join(dist, "index.html"))) throw new Error(item.id + " build did not produce dist/index.html");
    if (manifest.server_entry && !existsSync(path.join(dist, "server.js"))) throw new Error(item.id + " did not produce dist/server.js");

    const runtime = path.join(runtimeRoot, item.id);
    const publicDir = path.join(publicRoot, item.id);
    mkdirSync(runtime, { recursive: true });
    mkdirSync(publicDir, { recursive: true });
    cpSync(dist, runtime, { recursive: true });
    for (const entry of readdirSync(dist)) if (entry !== "server.js") cpSync(path.join(dist, entry), path.join(publicDir, entry), { recursive: true });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
console.log("Built " + selected.length + " independent project artifact(s) for " + mode + ".");
