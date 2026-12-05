#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const selection = JSON.parse(readFileSync("_src/selection.json", "utf8"));
if (!["preview", "production"].includes(selection.build_type)) throw new Error("Invalid prepared build type.");
rmSync("_build/capabilities", { recursive: true, force: true });
mkdirSync("_build/capabilities", { recursive: true });
for (const pin of selection.capabilities ?? []) {
  const source = path.resolve("_src/capabilities", pin.id);
  const manifest = JSON.parse(readFileSync(path.join(source, "capability.json"), "utf8"));
  if (manifest.id !== pin.id || manifest.version !== pin.version) throw new Error("Capability manifest/pin mismatch: " + pin.id);
  const destination = path.resolve("_build/capabilities", pin.id);
  mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(source)) {
    if (entry !== "server") cpSync(path.join(source, entry), path.join(destination, entry), { recursive: true });
  }
  if (manifest.client_entry && !existsSync(path.join(source, manifest.client_entry))) throw new Error("Missing capability client entry: " + pin.id);
  if (manifest.server_entry) {
    const entry = path.join(source, manifest.server_entry);
    if (!existsSync(entry)) throw new Error("Missing capability server entry: " + pin.id);
    mkdirSync(path.join(destination, "server"), { recursive: true });
    execFileSync("npx", ["esbuild", entry, "--bundle", "--format=esm", "--platform=browser", "--target=es2022", "--outfile=" + path.join(destination, "server.js")], { stdio: "inherit" });
  }
  if (manifest.client_package) {
    const packageFile = path.join(destination, "package.json");
    if (!existsSync(packageFile)) throw new Error("Capability client package is missing package.json: " + pin.id);
    const pkg = JSON.parse(readFileSync(packageFile, "utf8"));
    if (pkg.name !== manifest.client_package || pkg.version !== manifest.version) throw new Error("Capability package identity/version mismatch: " + pin.id);
  }
}
console.log("Built " + (selection.capabilities ?? []).length + " capability artifact(s).");
