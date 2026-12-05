#!/usr/bin/env node
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
rmSync("dist", { recursive: true, force: true });
execFileSync("vite", ["build", "--outDir", "dist"], { stdio: "inherit" });
mkdirSync("dist", { recursive: true });
execFileSync("esbuild", ["server/index.ts", "--bundle", "--format=esm", "--platform=browser", "--target=es2022", "--outfile=dist/server.js"], { stdio: "inherit" });
cpSync("project.json", "dist/project.json");
