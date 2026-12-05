#!/usr/bin/env node
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import * as fs from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";

const root = process.cwd();
const temporary = mkdtempSync(path.join(os.tmpdir(), "creator-extracted-project-"));
const packed = path.join(temporary, "packages");
const project = path.join(temporary, "idea-garden");
fs.mkdirSync(packed, { recursive: true });

function copyProject(source, destination) {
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
  for (const name of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, name.name);
    if (name.isDirectory() && !["node_modules", "dist", ".git"].includes(name.name)) result.push(...sourceFiles(file));
    else if (/\.tsx?$/.test(name.name)) result.push(file);
  }
  return result;
}

try {
  copyProject(path.resolve("projects/idea-garden"), project);
  const manifest = JSON.parse(readFileSync(path.join(project, "project.json"), "utf8"));
  const projectPackageFile = path.join(project, "package.json");
  const projectPackage = JSON.parse(readFileSync(projectPackageFile, "utf8"));
  const clientPackages = [];

  for (const pin of manifest.capabilities ?? []) {
    const capabilityDirectory = path.resolve("capabilities", pin.id);
    const capability = JSON.parse(readFileSync(path.join(capabilityDirectory, "capability.json"), "utf8"));
    const expectedTag = "capability/" + pin.id + "/v" + pin.version;
    if (capability.id !== pin.id || capability.version !== pin.version || pin.tag !== expectedTag) {
      throw new Error("Idea Garden has an invalid capability release pin: " + pin.id);
    }
    if (!capability.client_package) continue;

    const packageFile = path.join(capabilityDirectory, "package.json");
    if (!existsSync(packageFile)) throw new Error("Missing client package metadata for capability " + pin.id);
    const packageMetadata = JSON.parse(readFileSync(packageFile, "utf8"));
    if (packageMetadata.private || packageMetadata.name !== capability.client_package || packageMetadata.version !== capability.version) {
      throw new Error("Capability client package identity/version mismatch: " + pin.id);
    }
    if (!projectPackage.dependencies?.[capability.client_package]) {
      throw new Error("Idea Garden must declare client package " + capability.client_package);
    }
    const tarballName = execFileSync("npm", ["pack", capabilityDirectory, "--pack-destination", packed, "--silent"], {
      cwd: root,
      encoding: "utf8"
    }).trim().split("\n").at(-1);
    const tarball = path.join(packed, tarballName);
    if (!existsSync(tarball)) throw new Error("npm pack did not create the capability tarball: " + pin.id);
    projectPackage.dependencies[capability.client_package] = "file:" + tarball;
    clientPackages.push({ id: pin.id, name: capability.client_package, tarballName });
    console.log("Packed capability package: " + tarballName);
  }
  if (!clientPackages.length) throw new Error("Idea Garden must consume at least one independently packaged client capability.");
  writeFileSync(projectPackageFile, JSON.stringify(projectPackage, null, 2) + "\n");

  const env = { ...process.env };
  for (const key of ["CLOUDFLARE_API_TOKEN", "CF_API_TOKEN", "CLOUDFLARE_API_KEY", "SUPABASE_SERVICE_ROLE_KEY"]) delete env[key];
  execFileSync("npm", ["install", "--prefix", project, "--no-package-lock", "--no-audit", "--no-fund"], { env, stdio: "inherit" });
  execFileSync("npm", ["run", "build"], { cwd: project, env, stdio: "inherit" });

  for (const relative of ["dist/index.html", "dist/project.json", "dist/server.js"]) {
    if (!existsSync(path.join(project, relative))) throw new Error("Independent project build is missing " + relative);
  }
  for (const file of sourceFiles(project)) {
    const source = readFileSync(file, "utf8");
    if (/from\s+["'][^"']*(?:capabilities|platform)\//.test(source)) {
      throw new Error("Project source imports private kit source by relative path: " + file);
    }
  }
  console.log("Independent Idea Garden build passed using " + clientPackages.length + " packed capability package(s).");
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
