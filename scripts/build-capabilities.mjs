#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { outputPaths } from "./build-output-paths.mjs";

const selection = JSON.parse(readFileSync(path.join(outputPaths.source, "selection.json"), "utf8"));
if (!["preview", "production"].includes(selection.build_type)) throw new Error("Invalid prepared build type.");
rmSync(outputPaths.compiledCapabilities, { recursive: true, force: true });
mkdirSync(outputPaths.compiledCapabilities, { recursive: true });
for (const pin of selection.capabilities ?? []) {
  const source = path.join(outputPaths.sourceCapabilities, pin.id);
  const manifest = JSON.parse(readFileSync(path.join(source, "capability.json"), "utf8"));
  if (manifest.id !== pin.id || manifest.version !== pin.version) throw new Error("Capability manifest/pin mismatch: " + pin.id);
  const packageFile = path.join(source, "package.json");
  const pkg = existsSync(packageFile) ? JSON.parse(readFileSync(packageFile, "utf8")) : null;
  if (pkg && (Object.keys(pkg.dependencies ?? {}).length || Object.keys(pkg.devDependencies ?? {}).length)) {
    execFileSync("npm", ["install", "--prefix", source, "--no-package-lock", "--no-audit", "--no-fund"], { stdio: "inherit" });
  }
  const destination = path.join(outputPaths.compiledCapabilities, pin.id);
  mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(source)) {
    if (!["server", "node_modules", "dist"].includes(entry)) cpSync(path.join(source, entry), path.join(destination, entry), { recursive: true });
  }
  if (manifest.client_entry && !existsSync(path.join(source, manifest.client_entry))) throw new Error("Missing capability client entry: " + pin.id);
  if (manifest.server_entry) {
    const entry = path.join(source, manifest.server_entry);
    if (!existsSync(entry)) throw new Error("Missing capability server entry: " + pin.id);
    mkdirSync(path.join(destination, "server"), { recursive: true });
    execFileSync("npx", ["esbuild", entry, "--bundle", "--format=esm", "--platform=browser", "--target=es2022", "--outfile=" + path.join(destination, "server.js")], {
      env: { ...process.env, NODE_PATH: path.join(source, "node_modules") },
      stdio: "inherit"
    });
  }
  if (manifest.client_package) {
    const packageFile = path.join(destination, "package.json");
    if (!existsSync(packageFile)) throw new Error("Capability client package is missing package.json: " + pin.id);
    const pkg = JSON.parse(readFileSync(packageFile, "utf8"));
    if (pkg.name !== manifest.client_package || pkg.version !== manifest.version) throw new Error("Capability package identity/version mismatch: " + pin.id);
  }
}
console.log("Built " + (selection.capabilities ?? []).length + " capability artifact(s).");
