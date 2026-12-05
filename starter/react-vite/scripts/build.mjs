#!/usr/bin/env node
import { cpSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";

execFileSync("vite", ["build"], { stdio: "inherit" });
execFileSync("esbuild", [
  "server/index.ts", "--bundle", "--format=esm", "--platform=browser",
  "--target=es2022", "--outfile=dist/server.js"
], { stdio: "inherit" });
cpSync("project.json", "dist/project.json");
if (existsSync("README.md")) cpSync("README.md", "dist/README.md");
