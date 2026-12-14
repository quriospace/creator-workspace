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
  const packageFile = path.resolve("capabilities/supabase-data/package.json");
  const capability = JSON.parse(readFileSync(packageFile, "utf8"));
  if (capability.private || capability.name !== "@creator-workspace/supabase-data" || !/^\d+\.\d+\.\d+$/.test(capability.version)) {
    throw new Error("Supabase data capability must be a publishable, semver-versioned package.");
  }
  function packCapability(packagePath, expectedName) {
    const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
    if (packageJson.private || packageJson.name !== expectedName || !/^\d+\.\d+\.\d+$/.test(packageJson.version)) {
      throw new Error(expectedName + " capability must be a publishable, semver-versioned package.");
    }
    const name = execFileSync("npm", ["pack", path.dirname(packagePath), "--pack-destination", packed, "--silent"], {
      cwd: root,
      encoding: "utf8"
    }).trim().split("\n").at(-1);
    const file = path.join(packed, name);
    if (!existsSync(file)) throw new Error("npm pack did not create the capability tarball for " + expectedName);
    console.log("Packed capability package: " + name);
    return { packageJson, file };
  }
  const supabasePackage = packCapability(packageFile, "@creator-workspace/supabase-data");
  const learningPackage = packCapability(
    path.resolve("capabilities/learning-assistant/package.json"),
    "@creator-workspace/learning-assistant"
  );

  copyProject(path.resolve("projects/idea-garden"), project);
  const manifestFile = path.join(project, "project.json");
  const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
  const capabilityPin = manifest.capabilities?.find(pin => pin.id === "supabase-data");
  if (!capabilityPin) throw new Error("Idea Garden must explicitly pin the supabase-data capability release.");
  // This extraction fixture tests the current package source independently of the
  // project's separately versioned immutable release pin.
  capabilityPin.version = capability.version;
  capabilityPin.tag = "capability/supabase-data/v" + capability.version;
  const learningPin = manifest.capabilities?.find(pin => pin.id === "learning-assistant");
  if (!learningPin) throw new Error("Idea Garden must explicitly pin the learning-assistant capability release.");
  learningPin.version = learningPackage.packageJson.version;
  learningPin.tag = "capability/learning-assistant/v" + learningPackage.packageJson.version;
  writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + "\n");

  const projectPackageFile = path.join(project, "package.json");
  const projectPackage = JSON.parse(readFileSync(projectPackageFile, "utf8"));
  projectPackage.dependencies["@creator-workspace/supabase-data"] = "file:" + supabasePackage.file;
  projectPackage.dependencies["@creator-workspace/learning-assistant"] = "file:" + learningPackage.file;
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
  console.log("Independent Idea Garden build passed using the packed capability package.");
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
