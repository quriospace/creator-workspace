#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });
for (const file of ["index.html", "styles.css", "app.js"]) cpSync(file, "dist/" + file);
if (existsSync("assets")) cpSync("assets", "dist/assets", { recursive: true });
execFileSync("esbuild", [
  "server/index.ts", "--bundle", "--format=esm", "--platform=browser",
  "--target=es2022", "--outfile=dist/server.js"
], { stdio: "inherit" });
cpSync("project.json", "dist/project.json");
