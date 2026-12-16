#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const output = process.env.PROJECT_BUILD_OUTPUT_DIR ?? "dist";
rmSync(output, { recursive: true, force: true });
mkdirSync(output, { recursive: true });
for (const file of ["index.html", "styles.css", "app.js"]) cpSync(file, output + "/" + file);
if (existsSync("assets")) cpSync("assets", output + "/assets", { recursive: true });
execFileSync("esbuild", ["server/index.ts", "--bundle", "--format=esm", "--platform=browser", "--target=es2022", "--outfile=" + output + "/server.js"], { stdio: "inherit" });
cpSync("project.json", output + "/project.json");
