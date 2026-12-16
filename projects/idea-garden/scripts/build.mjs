#!/usr/bin/env node
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const output = process.env.PROJECT_BUILD_OUTPUT_DIR ?? "dist";
rmSync(output, { recursive: true, force: true });
execFileSync("vite", ["build", "--outDir", output], { stdio: "inherit" });
mkdirSync(output, { recursive: true });
execFileSync("esbuild", ["server/index.ts", "--bundle", "--format=esm", "--platform=browser", "--target=es2022", "--outfile=" + output + "/server.js"], { stdio: "inherit" });
cpSync("project.json", output + "/project.json");
